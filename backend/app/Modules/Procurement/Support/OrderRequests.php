<?php

namespace App\Modules\Procurement\Support;

use App\Modules\Procurement\Models\PoLine;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Schema;

/**
 * Which requests an order carries, and which orders a request is on.
 *
 * An order can hold several items for one supplier; each line remembers its request in
 * po_lines.procurement_request_id (docs/migrations/P7_apply.sql). Until that column exists, every
 * order has one line from purchase_orders.procurement_request_id, exactly as before.
 */
class OrderRequests
{
    private static ?bool $linked = null;

    /** True once P7 has added po_lines.procurement_request_id. */
    public static function linked(): bool
    {
        return self::$linked ??= Schema::hasColumn('po_lines', 'procurement_request_id');
    }

    /** For tests that add or drop the column. */
    public static function forget(): void
    {
        self::$linked = null;
    }

    /** The request a line came from. */
    public static function ofLine(PoLine $line, PurchaseOrder $po): ?string
    {
        return (self::linked() ? $line->procurement_request_id : null) ?? $po->procurement_request_id;
    }

    /** @return array<int, string> every request on the order, the order's own first */
    public static function ofOrder(PurchaseOrder $po): array
    {
        $ids = [$po->procurement_request_id];
        if (self::linked()) {
            foreach ($po->lines as $line) {
                $ids[] = $line->procurement_request_id;
            }
        }

        return array_values(array_unique(array_filter($ids)));
    }

    /** What was approved for every item on the order, together. */
    public static function approvedAmount(PurchaseOrder $po): float
    {
        return (float) ProcurementRequest::query()->whereIn('id', self::ofOrder($po))->sum('total_estimate');
    }

    /** Limits an order query to the orders that carry this request. */
    public static function whereCarries(Builder $q, string $requestId): Builder
    {
        return $q->where(fn ($w) => $w->where('purchase_orders.procurement_request_id', $requestId)
            ->when(self::linked(), fn ($w) => $w->orWhereIn('purchase_orders.id',
                PoLine::query()->select('po_id')->where('procurement_request_id', $requestId))));
    }
}
