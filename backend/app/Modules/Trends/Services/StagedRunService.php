<?php

namespace App\Modules\Trends\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

/**
 * One trend scan, run in three steps so the page can show the agent working.
 *
 *   1 start    read every source           -> headline counts, per source
 *   2 extract  the Trend Spotter (AI)      -> the products named in them
 *   3 analyze  the Trend Judge (AI) + code -> scored cards for the manager
 *
 * The page calls them in order and shows each one finishing with its real
 * numbers. Between steps the headlines and candidates are kept in Laravel's
 * cache, not in the database: they are working notes, not records.
 *
 * Only step 3 writes anything, and only to the five trend tables. Nothing here
 * orders anything, drafts a purchase order, or changes stock or Item Master.
 */
class StagedRunService
{
    private const CACHE_MINUTES = 30;

    public function __construct(private TrendDataReader $reader)
    {
    }

    /** Step 1. Create the run and read every source. */
    public function start(string $region): array
    {
        $lock = Cache::lock('trends:run', 30);
        if (! $lock->get()) {
            return $this->busy('A scan is already starting. Give it a moment.');
        }

        try {
            $this->closeStaleRuns();

            $active = DB::table('trend_search_runs')->where('status', 'running')->first();
            if ($active) {
                return $this->busy('A scan is already running.', (int) $active->run_id);
            }

            $runId = (int) DB::table('trend_search_runs')->insertGetId([
                'started_at' => $this->now(),
                'status' => 'running',
                'trigger_type' => 'manual',
            ], 'run_id');
        } finally {
            $lock->release();
        }

        try {
            $result = $this->callAgents('/trends/collect', ['region' => $region], 90);

            $now = $this->now();
            foreach ($result['sources'] ?? [] as $status) {
                DB::table('trend_source')->insert(ScanResultMapper::sourceRow($status, $runId, $region, $now));
            }

            $this->put($runId, 'region', $region);
            $this->put($runId, 'articles', $result['articles'] ?? []);

            return ['http' => 200, 'body' => [
                'run_id' => $runId,
                'step' => 'collect',
                'sources' => $result['sources'] ?? [],
                'counts' => $result['counts'] ?? [],
                'next' => 'extract',
            ]];
        } catch (Throwable $e) {
            return $this->fail($runId, $region, $e, 'collect');
        }
    }

    /** Step 2. The Trend Spotter names the products in those headlines. */
    public function extract(int $runId): array
    {
        $region = $this->get($runId, 'region');
        $articles = $this->get($runId, 'articles');
        if ($articles === null) {
            return ['http' => 409, 'body' => ['message' => 'That scan has expired. Start a new one.']];
        }

        try {
            $result = $this->callAgents('/trends/extract', ['articles' => $articles], 180);
            $this->put($runId, 'candidates', $result['candidates'] ?? []);

            return ['http' => 200, 'body' => [
                'run_id' => $runId,
                'step' => 'extract',
                'candidates' => $result['candidates'] ?? [],
                'blocked_out' => $result['blocked_out'] ?? [],
                'counts' => $result['counts'] ?? [],
                'next' => 'analyze',
            ]];
        } catch (Throwable $e) {
            return $this->fail($runId, (string) $region, $e, 'extract');
        }
    }

    /** Step 3. Judge, score, match, suggest quantities, and save. */
    public function analyze(int $runId): array
    {
        $region = (string) ($this->get($runId, 'region') ?? 'Goa');
        $candidates = $this->get($runId, 'candidates');
        if ($candidates === null) {
            return ['http' => 409, 'body' => ['message' => 'That scan has expired. Start a new one.']];
        }

        try {
            $snapshots = $this->reader->snapshots(now());
            $result = $this->callAgents('/trends/analyze', [
                'region' => $region,
                'candidates' => $candidates,
                'products' => $this->reader->products(),
                'snapshots' => $snapshots,
            ], 240);

            $counts = DB::transaction(fn () => $this->store($runId, $region, $result, $snapshots));
            $this->forget($runId);

            return ['http' => 200, 'body' => [
                'run_id' => $runId,
                'step' => 'analyze',
                'status' => 'completed',
                'kept' => $result['kept'] ?? [],
                'dropped' => $result['dropped'] ?? [],
                'counts' => $counts,
                'next' => null,
            ]];
        } catch (Throwable $e) {
            return $this->fail($runId, $region, $e, 'analyze');
        }
    }

    // ---------------------------------------------------------------- storing

    private function store(int $runId, string $region, array $result, array $snapshots): array
    {
        $now = $this->now();
        $reorder = [];
        foreach ($snapshots as $s) {
            $reorder[$s['product_id']] = $s['reorder_level'];
        }

        $insightIds = [];
        foreach ($result['trends'] ?? [] as $trend) {
            $row = ScanResultMapper::insightRow($trend, $runId, $region, $now);
            $key = strtolower(trim($trend['scored']['keyword']));
            $insightIds[$key] = (int) DB::table('trend_insights')->insertGetId($row, 'insights_id');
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

        DB::table('trend_search_runs')->where('run_id', $runId)
            ->update(['status' => 'completed', 'completed_at' => $now]);

        return [
            'insights' => count($insightIds),
            'recommendations' => $recCount,
            'product_opportunities' => $oppCount,
            'new_product_ideas' => $ideaCount,
        ];
    }

    // ---------------------------------------------------------------- helpers

    /** POST to the agents service with the shared token. */
    private function callAgents(string $path, array $body, int $timeout): array
    {
        $response = Http::acceptJson()
            ->withToken((string) config('trends.agents_token'))
            ->timeout($timeout)
            ->connectTimeout(5)
            ->post(rtrim((string) config('trends.agents_url'), '/').$path, $body);

        if ($response->status() === 401) {
            throw new RuntimeException('The AI service refused the token. AGENTS_API_TOKEN differs between agents/.env and backend/.env.');
        }
        if ($response->status() === 503) {
            throw new RuntimeException((string) ($response->json('detail') ?: 'The AI service is not set up yet.'));
        }
        if ($response->failed()) {
            throw new RuntimeException('The AI service answered HTTP '.$response->status().'.');
        }

        $data = $response->json();
        if (! is_array($data)) {
            throw new RuntimeException('The AI service returned an answer Laravel could not read.');
        }

        return $data;
    }

    /** A run stuck on "running" for too long is dead: close it so it cannot block forever. */
    private function closeStaleRuns(): void
    {
        DB::table('trend_search_runs')
            ->where('status', 'running')
            ->where('started_at', '<', now()->utc()->subMinutes((int) config('trends.stale_run_minutes'))->format('Y-m-d H:i:s'))
            ->update(['status' => 'failed', 'completed_at' => $this->now()]);
    }

    /** Record the failure where the page can show it, and close the run. */
    private function fail(int $runId, string $region, Throwable $e, string $step): array
    {
        try {
            DB::table('trend_source')->insert([
                'run_id' => $runId,
                'source_name' => 'step: '.$step,
                'query' => mb_substr($e->getMessage(), 0, 500),
                'search_region' => $region,
                'search_time' => $this->now(),
                'status' => 'failed',
            ]);
            DB::table('trend_search_runs')->where('run_id', $runId)
                ->update(['status' => 'failed', 'completed_at' => $this->now()]);
        } catch (Throwable) {
            // nothing more we can do; the stale-run check will close it later
        }
        $this->forget($runId);

        return ['http' => 502, 'body' => [
            'run_id' => $runId,
            'step' => $step,
            'status' => 'failed',
            'message' => $e->getMessage(),
        ]];
    }

    private function busy(string $message, ?int $runId = null): array
    {
        return ['http' => 409, 'body' => array_filter(
            ['status' => 'busy', 'message' => $message, 'run_id' => $runId],
            fn ($v) => $v !== null
        )];
    }

    private function key(int $runId, string $part): string
    {
        return "trends:run:{$runId}:{$part}";
    }

    private function put(int $runId, string $part, mixed $value): void
    {
        Cache::put($this->key($runId, $part), $value, now()->addMinutes(self::CACHE_MINUTES));
    }

    private function get(int $runId, string $part): mixed
    {
        return Cache::get($this->key($runId, $part));
    }

    private function forget(int $runId): void
    {
        foreach (['region', 'articles', 'candidates'] as $part) {
            Cache::forget($this->key($runId, $part));
        }
    }

    private function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s');
    }
}
