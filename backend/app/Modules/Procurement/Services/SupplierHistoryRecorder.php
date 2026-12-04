<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\GoodsReceipt;
use App\Modules\Procurement\Models\PoLine;
use App\Modules\Procurement\Models\PurchaseOrder;
use Carbon\CarbonImmutable;

/**
 * Turns a goods receipt into ONE supplier_order_history row (flow step 16),
 * which feeds supplier scoring and flags next time.
 *
 * Writes only through the insert-only SupplierOrderHistoryWriter; never updates
 * or deletes history. A new item's receipts are skipped until it is in
 * item_master, then NewItemService records them.
 */
class SupplierHistoryRecorder
{
    public function __construct(
        private readonly SupplierOrderHistoryWriter $writer,
        private readonly AuditLogger $audit,
    ) {}

    /** @return int|null history_id, or null when the PO lacks a supplier/product link (e.g. new items) */
    public function recordReceipt(PurchaseOrder $po, PoLine $line, GoodsReceipt $receipt): ?int
    {
        if (! $po->supplier_id || ! $line->product_id) {
            $this->audit->log('SUPPLIER_HISTORY_SKIPPED', 'goods_receipt', $receipt->id, null, [
                'reason' => $po->request?->request_type === 'new_item'
                    ? 'New item, not in item_master yet: written once a manager adds it'
                    : 'PO has no supplier_id or line has no product_id',
                'po_number' => $po->po_number,
            ]);

            return null;
        }

        $orderDate = CarbonImmutable::parse($po->order_date);
        $promised = CarbonImmutable::parse($po->expected_delivery ?? $po->order_date);
        $actual = CarbonImmutable::parse($receipt->received_date);
        $qualityIssue = $receipt->condition !== 'good' || (float) $receipt->damaged_qty > 0 || (bool) $receipt->wrong_brand;

        $historyId = $this->writer->insertDelivery(
            supplierId: (int) $po->supplier_id,
            productId: (int) $line->product_id,
            orderDate: $orderDate,
            promisedDeliveryDate: $promised,
            actualDeliveryDate: $actual,
            quantity: (int) round((float) $receipt->quantity_received), // supplier_order_history.quantity is integer
            unitPrice: (float) $line->unit_price,
            qualityIssue: $qualityIssue,
        );

        $this->audit->log('SUPPLIER_HISTORY_WRITTEN', 'goods_receipt', $receipt->id, null, [
            'history_id' => $historyId,
            'supplier_id' => (int) $po->supplier_id,
            'product_id' => (int) $line->product_id,
            'promised_delivery_date' => $promised->toDateString(),
            'actual_delivery_date' => $actual->toDateString(),
            'delay_days' => (int) $promised->diffInDays($actual, false),
            'quality_issue' => $qualityIssue,
        ]);

        return $historyId;
    }
}
