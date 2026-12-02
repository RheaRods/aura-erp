<?php

namespace App\Modules\Procurement\Services;

use Illuminate\Support\Facades\DB;

/**
 * INSERT-ONLY into item_master (the Inventory owner's table): one row when a
 * new item is received for the first time and a manager confirms it.
 *
 * There is deliberately no update or delete method here, and the ItemMaster
 * model stays read-only. selling_price, reorder_level and barcode are left
 * empty for the Inventory owner, who activates the item once it has a price.
 * (status is free text in the live table: no CHECK, default 'active'.)
 */
final class ItemMasterWriter
{
    public const NEW_ITEM_STATUS = 'inactive';

    /** @return int the new product_id */
    public function insertNewItem(string $sku, string $name, ?string $category, ?string $brand, ?string $unitOfMeasure): int
    {
        return (int) DB::table('item_master')->insertGetId([
            'sku' => $sku,
            'product_name' => $name,
            'category' => $category,
            'brand' => $brand,
            'unit_of_measure' => $unitOfMeasure,
            'status' => self::NEW_ITEM_STATUS,
        ], 'product_id');
    }
}
