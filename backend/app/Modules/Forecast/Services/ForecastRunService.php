<?php

namespace App\Modules\Forecast\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Throwable;

/**
 * One forecast run: lock -> read tables -> call the agents service -> save.
 *
 * Saved, all in one transaction (every part or none):
 *   demand_forecast    the next week, per product per day (predictions)
 *   forecast_features  what the engine saw on the data day, per product
 *   forecast_runs      the whole result the page shows, so it survives a restart
 *                      (only once docs/migrations/F2_apply.sql has been applied)
 *
 * It never orders anything and never changes a reorder level.
 */
class ForecastRunService
{
    private const CACHE_KEY = 'forecast:latest';

    /** How many full results are kept in forecast_runs. Older ones are removed. */
    private const KEEP_RUNS = 30;

    public function __construct(private ForecastDataReader $reader)
    {
    }

    /** True once the optional F2 tables exist. */
    public static function hasRunsTable(): bool
    {
        return Schema::hasTable('forecast_runs');
    }

    /** True once docs/migrations/F3_apply.sql has been applied. */
    public static function hasApprovalsTable(): bool
    {
        return Schema::hasTable('forecast_approvals');
    }

    /**
     * What a person has decided about each card for one forecast day:
     * [product_id => ['status' => pending|approved|removed, 'quantity' => n]].
     * Empty until the F3 table exists.
     */
    public function decisions(?string $asOf): array
    {
        if ($asOf === null || ! self::hasApprovalsTable()) {
            return [];
        }
        $out = [];
        foreach (DB::table('forecast_approvals')->where('as_of', $asOf)->get(['product_id', 'status', 'quantity']) as $r) {
            $out[(int) $r->product_id] = ['status' => $r->status, 'quantity' => (int) $r->quantity];
        }

        return $out;
    }

    public function latest(): ?array
    {
        if (self::hasRunsTable()) {
            // A cheap lookup of the newest run, then the decoded result is kept in the cache by run id.
            // A new run has a new id, so the cache never goes stale. The big jsonb is read once, not on every page open.
            $id = DB::table('forecast_runs')->max('run_id');
            if ($id !== null) {
                $result = Cache::remember("forecast:run:{$id}", 6 * 3600, function () use ($id) {
                    $json = DB::table('forecast_runs')->where('run_id', $id)->value('result');
                    $decoded = $json ? json_decode($json, true) : null;
                    if (! is_array($decoded)) {
                        return null;
                    }
                    // Saved in demand_forecast and forecast_features already; the page does not draw them.
                    unset($decoded['rows'], $decoded['features']);
                    $decoded['run_id'] = (int) $id;

                    return $decoded;
                });
                if (is_array($result)) {
                    return $result;
                }
            }
        }

        $v = Cache::get(self::CACHE_KEY);

        return is_array($v) ? $v : null;
    }

    /** @return array{http:int, body:array} */
    public function run(?int $leadDays): array
    {
        $lock = Cache::lock('forecast:run', (int) config('forecast.lock_seconds'));
        if (! $lock->get()) {
            return ['http' => 409, 'body' => ['status' => 'busy', 'message' => 'A forecast is already running. Wait for it to finish.']];
        }

        try {
            $payload = $this->reader->all();
            if (count($payload['sales']) === 0) {
                return ['http' => 422, 'body' => ['status' => 'no_data', 'message' => 'There are no sales in the last '.config('forecast.history_days').' days to forecast from.']];
            }

            $response = Http::acceptJson()
                ->withToken((string) config('forecast.agents_token'))
                ->timeout((int) config('forecast.agents_timeout_seconds'))
                ->post(rtrim((string) config('forecast.agents_url'), '/').'/forecast/run', $payload + [
                    'today' => now()->toDateString(),
                    'lead_days' => $leadDays ?? (int) config('forecast.lead_days'),
                ]);

            if ($response->status() === 422) {
                $detail = $response->json('detail');

                return ['http' => 422, 'body' => [
                    'status' => is_array($detail) ? ($detail['error'] ?? 'invalid_input') : 'invalid_input',
                    'message' => is_array($detail) ? ($detail['message'] ?? 'The forecast could not be made.') : 'The forecast could not be made.',
                ]];
            }
            if ($response->failed()) {
                return ['http' => 502, 'body' => ['status' => 'failed', 'message' => 'The forecast service answered HTTP '.$response->status().'.']];
            }

            $result = $response->json();
            if (! is_array($result) || ! isset($result['reorder'], $result['series'], $result['rows'], $result['features'])) {
                return ['http' => 502, 'body' => ['status' => 'failed', 'message' => 'The forecast service returned an unexpected answer.']];
            }

            $rows = $result['rows'];
            $features = $result['features'];
            unset($result['rows'], $result['features']);
            $result['status'] = 'ok';
            $result['generated_at'] = now()->toIso8601String();

            $saved = DB::transaction(fn () => $this->save($rows, $features, $result));
            $result['saved'] = $saved;
            if ($saved['run_id'] !== null) {
                $result['run_id'] = $saved['run_id'];
            } else {
                Cache::put(self::CACHE_KEY, $result, now()->addDays((int) config('forecast.cache_days')));
            }

            return ['http' => 200, 'body' => $result];
        } catch (Throwable $e) {
            return ['http' => 502, 'body' => [
                'status' => 'failed',
                'message' => 'The forecast failed: '.$e->getMessage()
                    .' If this mentions a column type or a unique constraint, the database changes in docs/migrations/F1_apply.sql have not been applied yet.',
            ]];
        } finally {
            $lock->release();
        }
    }

    /**
     * Save everything a run produces. Running again for the same data day
     * replaces that day's rows instead of piling up duplicates, so the tables
     * keep one forecast per day it was made, which is what the track record
     * later compares with what sold.
     */
    private function save(array $rows, array $features, array $result): array
    {
        $made = date('Y-m-d H:i:s', strtotime((string) $rows[0]['created_at']));

        $forecast = array_map(fn ($r) => [
            'product_id' => (int) $r['product_id'],
            'forecast_date' => $r['forecast_date'],
            'predicted_demand' => round((float) $r['predicted_demand'], 2),
            'predicted_stockout_days' => $r['predicted_stockout_days'] === null ? null : (int) $r['predicted_stockout_days'],
            'recommend_reorder_qty' => (int) $r['recommend_reorder_qty'],
            'confidence_score' => $r['confidence_score'] === null ? null : round((float) $r['confidence_score'], 2),
            'created_at' => $made,
        ], $rows);

        DB::table('demand_forecast')->where('created_at', $made)->delete();
        foreach (array_chunk($forecast, 500) as $chunk) {
            DB::table('demand_forecast')->insert($chunk);
        }

        $feat = array_map(fn ($f) => [
            'product_id' => (int) $f['product_id'],
            'feature_date' => $f['feature_date'],
            'sales_velocity' => round((float) $f['sales_velocity'], 2),
            'current_stock' => (int) $f['current_stock'],
            'reorder_level' => $f['reorder_level'] === null ? null : (int) $f['reorder_level'],
            'day_of_week' => (int) $f['day_of_week'],
            'month' => (int) $f['month'],
            'rolling_7_days_sales' => (int) $f['rolling_7_days_sales'],
            'rolling_30_days_sales' => (int) $f['rolling_30_days_sales'],
        ], $features);

        foreach (array_chunk($feat, 500) as $chunk) {
            DB::table('forecast_features')->upsert(
                $chunk,
                ['product_id', 'feature_date'],
                ['sales_velocity', 'current_stock', 'reorder_level', 'day_of_week', 'month', 'rolling_7_days_sales', 'rolling_30_days_sales'],
            );
        }

        $runId = null;
        if (self::hasRunsTable()) {
            $runId = (int) DB::table('forecast_runs')->insertGetId([
                'as_of' => $result['as_of'],
                'history_days' => (int) $result['history_days'],
                'lead_days' => (int) $result['assumptions']['lead_days'],
                'summary' => json_encode($result['summary']),
                'result' => json_encode($result),
            ], 'run_id');

            DB::table('forecast_runs')
                ->where('run_id', '<=', $runId - self::KEEP_RUNS)
                ->delete();
        }

        return ['demand_forecast' => count($forecast), 'forecast_features' => count($feat), 'run_id' => $runId];
    }
}
