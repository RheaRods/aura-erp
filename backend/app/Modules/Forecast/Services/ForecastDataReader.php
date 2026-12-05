<?php

namespace App\Modules\Forecast\Services;

use Illuminate\Support\Facades\DB;

/**
 * Reads what the forecast engine needs. Read-only: it never writes.
 *
 * The agents service has no database access, so everything it works from is
 * read here and sent across.
 */
class ForecastDataReader
{
    public function all(): array
    {
        $since = now()->subDays((int) config('forecast.history_days'))->startOfDay()->format('Y-m-d H:i:s');

        return [
            'sales' => $this->rows(DB::table('sales_order')
                ->where('sale_date', '>=', $since)
                ->orderBy('sale_id')
                ->get(['order_id', 'product_id', 'qty_sold', 'sale_date'])),
            'ledger' => $this->rows(DB::table('stock_ledger')
                ->where('transaction_date', '>=', $since)
                ->orderBy('ledger_id')
                ->get(['ledger_id', 'product_id', 'transaction_type', 'qty', 'current_stock', 'transaction_date'])),
            'items' => $this->rows(DB::table('item_master')
                ->get(['product_id', 'product_name', 'category', 'selling_price', 'reorder_level'])),
            'batches' => $this->rows(DB::table('inventory_batches')
                ->where('quantity_available', '>', 0)
                ->get(['batch_id', 'product_id', 'expiry_date', 'quantity_available', 'unit_cost'])),
        ];
    }

    /** Plain arrays, with numeric strings from the database turned into numbers. */
    private function rows($rows): array
    {
        return $rows->map(function ($r) {
            $a = (array) $r;
            foreach (['qty_sold', 'qty', 'current_stock', 'selling_price', 'quantity_available', 'unit_cost'] as $k) {
                if (array_key_exists($k, $a) && $a[$k] !== null) {
                    $a[$k] = (float) $a[$k];
                }
            }
            foreach (['sale_date', 'transaction_date', 'expiry_date'] as $k) {
                if (array_key_exists($k, $a) && $a[$k] !== null) {
                    $a[$k] = (string) $a[$k];
                }
            }

            return $a;
        })->all();
    }
}
