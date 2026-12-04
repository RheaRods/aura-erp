<?php

namespace App\Modules\Inventory\Services;

/**
 * Turns an item_master row plus its stock totals into the shape the Inventory page shows.
 * Pure function (no database), so it is easy to test.
 */
final class InventoryMapper
{
    public static function stockStatus(int $available, int $reorderLevel): string
    {
        if ($available <= 0) {
            return 'Out of Stock';
        }

        return $available <= $reorderLevel ? 'Low Stock' : 'In Stock';
    }

    /**
     * @param  array<string,mixed>  $master  an item_master row
     * @param  array<string,mixed>|null  $stock  totals of its usable batches: available, cost_value, next_expiry
     */
    public static function item(array $master, ?array $stock): array
    {
        $available = (int) ($stock['available'] ?? 0);
        $reorder = (int) ($master['reorder_level'] ?? 0);
        $cost = ($stock !== null && $available > 0 && ($stock['cost_value'] ?? null) !== null)
            ? round(((float) $stock['cost_value']) / $available, 2)
            : null;

        return [
            'id' => (int) $master['product_id'],
            'sku' => $master['sku'],
            'product' => $master['product_name'],
            'brand' => $master['brand'] ?? null,
            'category' => $master['category'] ?? null,
            'available' => $available,
            'reorderLevel' => $reorder,
            'unitCost' => $cost,
            'sellingPrice' => isset($master['selling_price']) ? (float) $master['selling_price'] : null,
            'nextExpiry' => $stock['next_expiry'] ?? null,
            'itemStatus' => $master['status'] ?? null,
            'status' => self::stockStatus($available, $reorder),
        ];
    }
}