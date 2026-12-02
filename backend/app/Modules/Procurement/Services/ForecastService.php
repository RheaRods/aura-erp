<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\AiRecommendation;
use App\Modules\Procurement\Models\InventoryOpportunity;
use Illuminate\Support\Facades\DB;

/**
 * "From forecasting": rows in Tanvi's tables that have not become a request
 * yet. READ-ONLY on her tables: a row counts as used when a non-rejected
 * procurement request points at it through source_*_id.
 */
class ForecastService
{
    private const LIMIT = 100;

    public function open(): array
    {
        $reorders = AiRecommendation::query()
            ->with('product:product_id,sku,product_name,unit_of_measure')
            ->where(fn ($q) => $q->whereNull('status')->orWhereRaw("lower(status) <> 'rejected'"))
            ->whereNotIn('recommend_id', $this->usedIds('source_recommendation_id'))
            ->orderByDesc('created_at')
            ->limit(self::LIMIT)
            ->get()
            ->map(fn (AiRecommendation $r) => [
                'key' => "rec-{$r->recommend_id}",
                'request_type' => 'reorder',
                'source_recommendation_id' => $r->recommend_id,
                'source_opportunity_id' => null,
                'product_id' => $r->product_id,
                'product_name' => $r->product?->product_name ?? $r->product_name,
                'category' => null,
                'unit_of_measure' => $r->product?->unit_of_measure,
                'quantity' => $r->recommend_qty,
                'priority' => self::priority($r->priority),
                'reason' => $r->reason,
                'created_at' => $r->created_at,
            ]);

        $newItems = InventoryOpportunity::query()
            ->from('inventory_opportunities as o')
            ->leftJoin('trend_insights as t', 't.insights_id', '=', 'o.insights_id')
            ->whereNotIn('o.opportunity_id', $this->usedIds('source_opportunity_id'))
            ->orderByDesc('o.created_at')
            ->limit(self::LIMIT)
            ->get(['o.opportunity_id', 'o.product_name', 'o.recommendation_qty', 'o.priority', 'o.created_at', 't.category', 't.reason'])
            ->map(fn (InventoryOpportunity $o) => [
                'key' => "opp-{$o->opportunity_id}",
                'request_type' => 'new_item',
                'source_recommendation_id' => null,
                'source_opportunity_id' => $o->opportunity_id,
                'product_id' => null,
                'product_name' => $o->product_name,
                'category' => $o->category,
                'unit_of_measure' => null,
                'quantity' => $o->recommendation_qty,
                'priority' => self::priority($o->priority),
                'reason' => $o->reason,
                'created_at' => $o->created_at,
            ]);

        return $reorders->toBase()->concat($newItems->toBase())->values()->all();
    }

    /** Is there already a live (not rejected) request for this forecast row? Returns its number. */
    public function requestFor(string $sourceColumn, int $id): ?string
    {
        return DB::table('procurement_requests')->where($sourceColumn, $id)->where('status', '<>', 'rejected')->value('request_number');
    }

    /** Forecast priorities are free text; map them onto procurement_requests_priority_check. */
    public static function priority(?string $value): string
    {
        return match (strtolower(trim((string) $value))) {
            'urgent', 'critical' => 'urgent',
            'high' => 'high',
            'low' => 'low',
            default => 'medium',
        };
    }

    private function usedIds(string $column)
    {
        return DB::table('procurement_requests')->select($column)->whereNotNull($column)->where('status', '<>', 'rejected');
    }
}
