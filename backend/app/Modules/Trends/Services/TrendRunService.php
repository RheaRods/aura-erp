<?php

namespace App\Modules\Trends\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

/**
 * Runs one trend scan: lock -> create run row -> call FastAPI -> store results.
 *
 * Never orders anything, never drafts a PO, never touches stock or item_master.
 * It only writes the five trend tables.
 */
class TrendRunService
{
    public function __construct(private TrendDataReader $reader)
    {
    }

    /** @return array{http:int, body:array} */
    public function start(string $region): array
    {
        $lock = Cache::lock('trends:run', (int) config('trends.lock_seconds'));
        if (! $lock->get()) {
            return $this->busy('A trend scan is already running. Wait for it to finish.');
        }

        try {
            // A run stuck on "running" for too long is dead: close it so it cannot block forever.
            DB::table('trend_search_runs')
                ->where('status', 'running')
                ->where('started_at', '<', now()->utc()->subMinutes((int) config('trends.stale_run_minutes'))->format('Y-m-d H:i:s'))
                ->update(['status' => 'failed', 'completed_at' => $this->now()]);

            $active = DB::table('trend_search_runs')->where('status', 'running')->first();
            if ($active) {
                return $this->busy('A trend scan is already running.', (int) $active->run_id);
            }

            $runId = (int) DB::table('trend_search_runs')->insertGetId([
                'started_at' => $this->now(),
                'status' => 'running',
                'trigger_type' => 'manual',
            ], 'run_id');

            return $this->execute($runId, $region);
        } finally {
            $lock->release();
        }
    }

    private function execute(int $runId, string $region): array
    {
        try {
            $snapshots = $this->reader->snapshots(now());
                        $response = Http::acceptJson()
                ->withToken((string) config('trends.agents_token'))
                ->timeout((int) config('trends.agents_timeout_seconds'))
                ->post(rtrim((string) config('trends.agents_url'), '/').'/trends/scan', [
                    'region' => $region,
                    'products' => $this->reader->products(),
                    'snapshots' => $snapshots,
                ]);

            if ($response->failed()) {
                throw new RuntimeException('Agents service answered HTTP '.$response->status());
            }

            $result = $response->json();
            if (! is_array($result) || ! isset($result['trends'], $result['source_statuses'])) {
                throw new RuntimeException('Agents service returned an unexpected answer.');
            }

            $counts = DB::transaction(fn () => $this->store($runId, $region, $result, $snapshots));

            return ['http' => 200, 'body' => ['run_id' => $runId, 'status' => $counts['status'], 'counts' => $counts['counts'], 'sources' => $result['source_statuses']]];
        } catch (Throwable $e) {
            $this->fail($runId, $region, $e);

            return ['http' => 502, 'body' => ['run_id' => $runId, 'status' => 'failed', 'message' => 'The scan failed: '.$e->getMessage()]];
        }
    }

    private function store(int $runId, string $region, array $result, array $snapshots): array
    {
        $now = $this->now();
        $reorder = [];
        foreach ($snapshots as $s) {
            $reorder[$s['product_id']] = $s['reorder_level'];
        }

        foreach ($result['source_statuses'] as $status) {
            DB::table('trend_source')->insert(ScanResultMapper::sourceRow($status, $runId, $region, $now));
        }

        $insightIds = [];
        foreach ($result['trends'] as $trend) {
            $row = ScanResultMapper::insightRow($trend, $runId, $region, $now);
            $insightIds[strtolower(trim($trend['scored']['keyword']))] = (int) DB::table('trend_insights')->insertGetId($row, 'insights_id');
        }

        $recs = ScanResultMapper::dedupeRecommendations($result['recommendations'] ?? []);
        $recCount = 0;
        $oppCount = 0;
        foreach ($recs as $rec) {
            $priority = ScanResultMapper::priority($rec, $reorder[$rec['product_id']] ?? null);
            $insightId = $insightIds[strtolower(trim($rec['keyword']))] ?? null;
            if ($insightId !== null) {
                DB::table('inventory_opportunities')->insert(ScanResultMapper::productOpportunityRow($rec, $insightId, $priority, $now));
                $oppCount++;
            }
            if (in_array($rec['action'], ['suggest_reorder', 'needs_human_review'], true)) {
                DB::table('ai_recommendations')->insert(ScanResultMapper::recommendationRow($rec, $runId, $region, $priority, $now));
                $recCount++;
            }
        }

        $ideaCount = 0;
        foreach ($result['new_product_ideas'] ?? [] as $idea) {
            $insightId = $insightIds[strtolower(trim($idea['keyword']))] ?? null;
            if ($insightId !== null) {
                DB::table('inventory_opportunities')->insert(ScanResultMapper::ideaOpportunityRow($idea, $insightId, $now));
                $ideaCount++;
            }
        }

        $status = ScanResultMapper::runStatus($result['source_statuses']);
        DB::table('trend_search_runs')->where('run_id', $runId)->update(['status' => $status, 'completed_at' => $now]);

        return ['status' => $status, 'counts' => [
            'insights' => count($insightIds),
            'recommendations' => $recCount,
            'product_opportunities' => $oppCount,
            'new_product_ideas' => $ideaCount,
        ]];
    }

    /** Record the failure where the page can show it, and close the run. */
    private function fail(int $runId, string $region, Throwable $e): void
    {
        try {
            DB::table('trend_source')->insert([
                'run_id' => $runId,
                'source_name' => 'agents_service',
                'query' => mb_substr($e->getMessage(), 0, 500),
                'search_region' => $region,
                'search_time' => $this->now(),
                'status' => 'failed',
            ]);
            DB::table('trend_search_runs')->where('run_id', $runId)->update(['status' => 'failed', 'completed_at' => $this->now()]);
        } catch (Throwable) {
            // nothing more we can do; the stale-run check will close it later
        }
    }

    private function busy(string $message, ?int $runId = null): array
    {
        return ['http' => 409, 'body' => array_filter(['status' => 'busy', 'message' => $message, 'run_id' => $runId], fn ($v) => $v !== null)];
    }

    private function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s');
    }
}



