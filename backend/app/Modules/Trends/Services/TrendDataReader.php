<?php

namespace App\Modules\Trends\Services;

use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Reads products, stock and sales for the agents service. READ ONLY.
 * Same rules as the demo snapshot used while building the Python side:
 *   stock_now      = quantity_available of ACTIVE, UNEXPIRED batches
 *   units_sold_30d = units sold in the last 30 days (all stores, stock has no store column)
 */
class TrendDataReader
{
    /** Active products, as the agents service expects them. */
    public function products(): array
    {
        return DB::table('item_master')
            ->where('status', 'active')
            ->orderBy('product_id')
            ->get(['product_id', 'product_name', 'brand', 'category'])
            ->map(fn ($r) => [
                'product_id' => (int) $r->product_id,
                'product_name' => (string) $r->product_name,
                'brand' => $r->brand,
                'category' => $r->category,
            ])
            ->all();
    }

    public function snapshots(Carbon $today): array
    {
        $today = $today->copy()->startOfDay();
        $since = $today->copy()->subDays(30);

        $products = DB::table('item_master')->where('status', 'active')->orderBy('product_id')
            ->get(['product_id', 'reorder_level']);

        $stock = DB::table('inventory_batches')
            ->where('status', 'active')
            ->where('quantity_available', '>', 0)
            ->where(fn ($q) => $q->whereNull('expiry_date')->orWhereDate('expiry_date', '>=', $today->toDateString()))
            ->groupBy('product_id')
            ->selectRaw('product_id, SUM(quantity_available) AS stock_now, MIN(expiry_date) AS earliest_expiry')
            ->get()->keyBy('product_id');

        $sales30 = DB::table('sales_order')
            ->where('sale_date', '>=', $since->toDateTimeString())
            ->groupBy('product_id')
            ->selectRaw('product_id, SUM(qty_sold) AS units, COUNT(*) AS lines')
            ->get()->keyBy('product_id');

        $history = DB::table('sales_order')
            ->groupBy('product_id')
            ->selectRaw('product_id, MIN(sale_date) AS first_sale, MAX(sale_date) AS last_sale')
            ->get()->keyBy('product_id');

        $out = [];
        foreach ($products as $p) {
            $id = (int) $p->product_id;
            $h = $history->get($id);
            $days = $h
                ? ((int) abs(Carbon::parse($h->first_sale)->startOfDay()->diffInDays(Carbon::parse($h->last_sale)->startOfDay()))) + 1
                : 0;

            $out[] = [
                'product_id' => $id,
                'stock_now' => (int) ($stock->get($id)->stock_now ?? 0),
                'earliest_expiry' => $stock->get($id)->earliest_expiry ?? null,
                'units_sold_30d' => (int) ($sales30->get($id)->units ?? 0),
                'sale_lines_30d' => (int) ($sales30->get($id)->lines ?? 0),
                'days_of_sales_history' => $days,
                'reorder_level' => (int) ($p->reorder_level ?? 0),
            ];
        }

        return $out;
    }
}