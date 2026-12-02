<?php

namespace App\Modules\Procurement\Services;

use Illuminate\Support\Facades\DB;

/**
 * INSERT-ONLY into item_master (the Inventory owner's table): one row when a
 * new item is received for the first time and a manager confirms it.
 *
 * There is deliberately no update or delete method here, and the ItemMaster
 * model stays read-only. selling_price, reorder_level and barcode are left
 * empty for the Inventory owner. status is left to the column default
 * ('active'): the live table has no CHECK and no "needs setup" value.
 */
final class ItemMasterWriter
{
    /** @return int the new product_id */
    public function insertNewItem(string $sku, string $name, ?string $category, ?string $brand, ?string $unitOfMeasure): int
    {
        return (int) DB::table('item_master')->insertGetId([
            'sku' => $sku,
            'product_name' => $name,
            'category' => $category,
            'brand' => $brand,
            'unit_of_measure' => $unitOfMeasure,
        ], 'product_id');
    }
}
