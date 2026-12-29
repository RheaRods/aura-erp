<?php

namespace App\Modules\CustomerOrders\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * How many of each product the customer app may sell right now:
 *
 *     free = current_stock of the product's latest stock_ledger row (highest ledger_id)
 *            minus its ACTIVE rows in stock_reservations
 *
 * Read only. This class never writes stock_ledger or anything else.
 *
 * Before the DB owner runs B2C1 there is no stock_reservations table, so
 * nothing is on hold and free = current_stock. If the team later switches to
 * inventory_batches.quantity_available, only this class changes.
 */
class StockAvailability
{
    /**
     * @param  list<int>  $productIds
     * @return array<int, int> product_id => free quantity (never below 0; 0 if no ledger row)
     */
    public function freeFor(array $productIds): array
    {
        $ids = array_values(array_unique(array_map('intval', $productIds)));
        if ($ids === []) {
            return [];
        }

        $free = array_fill_keys($ids, 0);

        $latest = DB::table('stock_ledger')
            ->select('product_id', 'current_stock')
            ->whereIn('ledger_id', function ($q) use ($ids) {
                $q->from('stock_ledger')
                    ->selectRaw('max(ledger_id)')
                    ->whereIn('product_id', $ids)
                    ->groupBy('product_id');
            })
            ->get();

        foreach ($latest as $row) {
            $free[(int) $row->product_id] = (int) $row->current_stock;
        }

        foreach ($this->heldFor($ids) as $productId => $held) {
            $free[$productId] -= $held;
        }

        return array_map(fn (int $n) => max(0, $n), $free);
    }

    /** @return array<int, int> product_id => quantity on hold */
    private function heldFor(array $ids): array
    {
        if (! $this->holdsTableExists()) {
            return [];
        }

        return DB::table('stock_reservations')
            ->where('status', 'active')
            ->whereIn('product_id', $ids)
            ->groupBy('product_id')
            ->selectRaw('product_id, sum(quantity) as held')
            ->pluck('held', 'product_id')
            ->map(fn ($n) => (int) $n)
            ->all();
    }

    /** Looked up every time: the DB owner may run B2C1 while the site is up. */
    private function holdsTableExists(): bool
    {
        return Schema::hasTable('stock_reservations');
    }
}
