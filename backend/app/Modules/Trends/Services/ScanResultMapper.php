<?php

namespace App\Modules\Trends\Services;

/**
 * Turns the FastAPI scan result into rows for the five trend tables.
 * Pure functions: no database, no framework, so they are easy to test.
 *
 * Rules enforced here because the database has no CHECK rules:
 *   priority : urgent | high | normal | low
 *   status   : pending | approved | rejected | ignored | sent_to_procurement
 */
final class ScanResultMapper
{
    /** Same 0.5 factor as agents/trends/recommend.py (UPLIFT_PER_SCORE). */
    private const UPLIFT_PER_SCORE = 0.5;

    public static function priority(array $rec, ?int $reorderLevel): string
    {
        if (($rec['action'] ?? '') === 'needs_human_review') {
            return 'low';
        }
        // Trending, but the formula says there is already enough for the next 21 days
        // including the trend uplift. Worth knowing about, not worth acting on today.
        if (($rec['action'] ?? '') === 'enough_stock') {
            return 'low';
        }
        $stock = $rec['stock_now'] ?? null;
        if ($stock !== null && (int) $stock === 0) {
            return 'urgent';
        }
        if ($stock !== null && $reorderLevel !== null && (int) $stock < $reorderLevel) {
            return 'high';
        }

        return ((int) ($rec['trend_score'] ?? 0)) >= 50 ? 'high' : 'normal';
    }

    public static function upliftPercent(string $direction, int $score): float
    {
        return $direction === 'increasing' ? round($score * self::UPLIFT_PER_SCORE, 2) : 0.0;
    }

    /**
     * One recommendation per product. If several keywords point at the same
     * product, keep the one with the largest suggested quantity and remember
     * every keyword that mentioned it.
     */
    public static function dedupeRecommendations(array $recs): array
    {
        $byProduct = [];
        foreach ($recs as $rec) {
            $id = $rec['product_id'];
            if (! isset($byProduct[$id])) {
                $rec['keywords'] = [$rec['keyword']];
                $byProduct[$id] = $rec;
                continue;
            }
            $kept = $byProduct[$id];
            $keywords = array_values(array_unique(array_merge($kept['keywords'], [$rec['keyword']])));
            if (((int) ($rec['suggested_qty'] ?? 0)) > ((int) ($kept['suggested_qty'] ?? 0))) {
                $kept = $rec;
            }
            $kept['keywords'] = $keywords;
            $byProduct[$id] = $kept;
        }

        return array_values($byProduct);
    }

    public static function sourceRow(array $status, int $runId, string $region, string $now): array
    {
        return [
            'run_id' => $runId,
            'source_name' => $status['source'],
            'query' => $status['error'] ?? $status['detail'] ?? null,
            'search_region' => $region,
            'search_time' => $now,
            'status' => $status['status'],
        ];
    }

    /** "completed" if at least one source worked, otherwise "failed". */
    public static function runStatus(array $statuses): string
    {
        foreach ($statuses as $s) {
            if (($s['status'] ?? '') === 'ok') {
                return 'completed';
            }
        }

        return 'failed';
    }

    public static function insightRow(array $trend, int $runId, string $region, string $now): array
    {
        $scored = $trend['scored'];
        $evidence = array_map(fn (array $s) => [
            'text' => $s['evidence'],
            'url' => $s['url'] ?? null,
            'source' => $s['source_type'],
            'origin' => $s['data_origin'],
        ], $scored['signals'] ?? []);

        $summary = [
            'direction' => $scored['direction'],
            'confidence' => $scored['confidence'],
            'source_types' => $scored['source_types'],
            'match_status' => $trend['status'],
            'breakdown' => $scored['breakdown'],
            'evidence' => $evidence,
        ];

        return [
            'run_id' => $runId,
            'product_name' => $scored['keyword'],
            'category' => $scored['category'] ?? null,
            'trend_score' => $scored['score'],
            'reason' => sprintf(
                'Score %d/100, %s confidence, trend %s. How it was worked out: %s',
                $scored['score'],
                $scored['confidence'],
                $scored['direction'],
                $scored['breakdown']
            ),
            'region' => $region,
            'source_summary' => json_encode($summary, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'created_at' => $now,
        ];
    }

    public static function productOpportunityRow(array $rec, int $insightId, string $priority, string $now): array
    {
        return [
            'insights_id' => $insightId,
            'product_name' => $rec['product_name'],
            'inventory_status' => $rec['action'],
            'recommendation_qty' => $rec['suggested_qty'] ?? null,
            'priority' => $priority,
            'estimated_demand_increase' => self::upliftPercent($rec['trend_direction'], (int) $rec['trend_score']),
            'created_at' => $now,
        ];
    }

    /** A new-product idea: no product id, SKU or supplier. Quantity is only an illustrative test amount. */
    public static function ideaOpportunityRow(array $idea, int $insightId, string $now): array
    {
        return [
            'insights_id' => $insightId,
            'product_name' => $idea['keyword'],
            'inventory_status' => 'new_product_opportunity',
            // Illustrative starter quantity from the agent. A person can edit it; it is not a measured need.
            'recommendation_qty' => isset($idea['suggested_test_qty']) ? (int) $idea['suggested_test_qty'] : null,
            'priority' => ((int) $idea['score']) >= 50 ? 'high' : 'normal',
            'estimated_demand_increase' => null,
            'created_at' => $now,
        ];
    }

    public static function recommendationRow(array $rec, int $runId, string $region, string $priority, string $now): array
    {
        $payload = [
            'run_id' => $runId,
            'region' => $region,
            'keywords' => $rec['keywords'],
            'history' => [], // approve / reject / edit entries are appended here later
        ];

        return [
            'product_id' => $rec['product_id'],
            'product_name' => $rec['product_name'],
            'recommendation_type' => 'reorder',
            'reason' => 'Trend: '.implode(', ', $rec['keywords']).'. '.$rec['note'],
            'recommend_qty' => $rec['suggested_qty'] ?? null,
            'priority' => $priority,
            'status' => 'pending',
            'original_payload_json' => json_encode($rec, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'edited' => false,
            'payload_json' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'rejection_reason' => null,
            'created_at' => $now,
        ];
    }
}
