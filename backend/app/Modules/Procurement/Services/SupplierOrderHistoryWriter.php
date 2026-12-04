<?php

namespace App\Modules\Procurement\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * One of only two writes procurement makes to teammates' tables (the other is
 * ItemMasterWriter).
 *
 * INSERT-ONLY into supplier_order_history (Akancha's table): one row per
 * received PO line. There is deliberately no update or delete method here,
 * and the SupplierOrderHistory model stays read-only.
 *
 * po_id is integer in the live table and can't hold our uuid purchase order
 * id, so it is always NULL (a purchase_order_id uuid column is proposed to
 * the owner; see PHASE_PLAN.md).
 */
final class SupplierOrderHistoryWriter
{
    /** @return int the new history_id */
    public function insertDelivery(
        int $supplierId,
        int $productId,
        CarbonImmutable $orderDate,
        CarbonImmutable $promisedDeliveryDate,
        CarbonImmutable $actualDeliveryDate,
        int $quantity,
        ?float $unitPrice,
        bool $qualityIssue,
    ): int {
        $delayDays = (int) $promisedDeliveryDate->startOfDay()->diffInDays($actualDeliveryDate->startOfDay(), false);

        return (int) DB::table('supplier_order_history')->insertGetId([
            'supplier_id' => $supplierId,
            'po_id' => null,
            'product_id' => $productId,
            'order_date' => $orderDate->toDateString(),
            'promised_delivery_date' => $promisedDeliveryDate->toDateString(),
            'actual_delivery_date' => $actualDeliveryDate->toDateString(),
            'delay_days' => $delayDays,
            'on_time' => $delayDays <= 0,
            'quantity' => $quantity,
            'unit_price' => $unitPrice,
            'quality_issue' => $qualityIssue,
        ], 'history_id');
    }
}
