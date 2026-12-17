<?php

namespace App\Modules\Owner\Support;

/**
 * One definition of "healthy, low, out of stock", used by the inventory list and the health counts.
 *
 *   unknown   the product has no stock_ledger row at all (its stock was never recorded), so nothing is guessed
 *   out       newest stock_ledger.current_stock is 0 or less
 *   low       stock is above 0 but at or below item_master.reorder_level
 *   in_stock  anything else
 *
 * Stock = current_stock of the NEWEST stock_ledger row of the product (DATA_MAP.md). The SQL below must give the
 * same answer as classify(); a test compares them.
 */
final class StockStatus
{
    public const ALL = ['in_stock', 'low', 'out', 'unknown'];

    public const SQL_CASE = "CASE
        WHEN t.current_stock IS NULL THEN 'unknown'
        WHEN t.current_stock <= 0 THEN 'out'
        WHEN i.reorder_level IS NOT NULL AND t.current_stock <= i.reorder_level THEN 'low'
        ELSE 'in_stock'
    END";

    public static function classify(?int $stock, ?int $reorderLevel): string
    {
        if ($stock === null) {
            return 'unknown';
        }
        if ($stock <= 0) {
            return 'out';
        }
        if ($reorderLevel !== null && $stock <= $reorderLevel) {
            return 'low';
        }

        return 'in_stock';
    }
}
