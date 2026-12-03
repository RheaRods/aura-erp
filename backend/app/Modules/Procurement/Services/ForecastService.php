<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\AiRecommendation;
use App\Modules\Procurement\Models\InventoryOpportunity;
use App\Modules\Procurement\Models\ItemMaster;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * "From forecasting": rows in Tanvi's tables that have not become a request
 * yet. READ-ONLY on her tables: a row counts as used when a non-rejected
 * procurement request points at it through source_*_id, or was made for the
 * same product after the row. Her opportunities are often products we already
 * stock: those are reorders, shown once even if both tables have them.
 */
class ForecastService
{
    private const LIMIT = 100;

    public function open(): array
    {
        $items = ItemMaster::query()->get(['product_id', 'product_name', 'category', 'unit_of_measure', 'status']);
        $byName = $items->keyBy(fn ($i) => self::key($i->product_name));
        $unitOf = $items->whereNotNull('unit_of_measure')->groupBy('category')->map(fn ($g) => $g->countBy('unit_of_measure')->sortDesc()->keys()->first());
        $requests = DB::table('procurement_requests')->where('status', '<>', 'rejected')->get(['product_id', 'product_name', 'created_at']);
        $requested = fn (?int $productId, ?string $name, $since) => $requests->contains(fn ($r) => ($productId !== null ? (int) $r->product_id === $productId : self::key($r->product_name) === self::key($name))
            && Carbon::parse($r->created_at)->gte(Carbon::parse($since ?? now())));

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
            ])
            ->reject(fn ($r) => $requested($r['product_id'], $r['product_name'], $r['created_at']));
        $shown = $reorders->pluck('product_id')->filter()->all();

        $newItems = InventoryOpportunity::query()
            ->from('inventory_opportunities as o')
            ->leftJoin('trend_insights as t', 't.insights_id', '=', 'o.insights_id')
            ->whereNotIn('o.opportunity_id', $this->usedIds('source_opportunity_id'))
            ->orderByDesc('o.created_at')
            ->limit(self::LIMIT)
            ->get(['o.opportunity_id', 'o.product_name', 'o.recommendation_qty', 'o.priority', 'o.created_at', 't.category', 't.reason'])
            ->toBase()
            ->map(fn (InventoryOpportunity $o) => [$o, $byName[self::key($o->product_name)] ?? null])
            ->reject(fn ($row) => $row[1] && in_array($row[1]->product_id, $shown, true))
            ->map(fn ($row) => [
                'key' => "opp-{$row[0]->opportunity_id}",
                'request_type' => $row[1] ? 'reorder' : 'new_item',
                'source_recommendation_id' => null,
                'source_opportunity_id' => $row[0]->opportunity_id,
                'product_id' => $row[1]?->product_id,
                'product_name' => $row[1]?->product_name ?? $row[0]->product_name,
                'category' => $row[0]->category,
                // A new item has no unit yet: suggest the usual one of its category.
                'unit_of_measure' => $row[1] ? $row[1]->unit_of_measure : ($unitOf[$row[0]->category] ?? null),
                'quantity' => $row[0]->recommendation_qty,
                'priority' => self::priority($row[0]->priority),
                'reason' => $row[0]->reason,
                'created_at' => $row[0]->created_at,
            ])
            ->reject(fn ($r) => $requested($r['product_id'], $r['product_name'], $r['created_at']));

        return $reorders->toBase()->concat($newItems)->values()->all();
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

    private static function key(?string $name): string
    {
        return mb_strtolower(trim((string) $name));
    }

    private function usedIds(string $column)
    {
        return DB::table('procurement_requests')->select($column)->whereNotNull($column)->where('status', '<>', 'rejected');
    }
}
