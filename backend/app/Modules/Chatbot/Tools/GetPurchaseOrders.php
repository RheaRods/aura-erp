<?php

namespace App\Modules\Chatbot\Tools;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\SuggestsActions;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Validation\Rule;

/**
 * READ-ONLY: purchase orders.
 *
 * Same model and the same status list as the Purchase Orders page
 * (Procurement\Controllers\PurchaseOrderController), with its own SELECT-only
 * query. Counts, totals and quantities are worked out here: the AI service
 * never calculates.
 *
 * Sent to the AI service, and nothing else: PO number, status, supplier name,
 * total amount, order date, expected delivery, the supplier's confirmation
 * status, request number, product name, priority, line count and ordered /
 * received quantity (and, for a single PO, each line's item and quantities).
 * NEVER sent: who created or approved it, cancellation reason, emails, dispatch
 * attempts, supplier replies, invoices, unit prices, ids, supplier contact data.
 */
final class GetPurchaseOrders implements ChatTool, SuggestsActions
{
    private const DEFAULT_LIMIT = 5;
    private const MAX_LINES = 10;

    public function name(): string
    {
        return 'get_purchase_orders';
    }

    public function description(): string
    {
        return 'Look up purchase orders: how many there are, how many in each status, their total value and, for each one, the PO number, status, '
            .'supplier, total amount, order date, expected delivery, whether the supplier confirmed, the request and product it is for, its priority '
            .'and the quantity ordered versus received. Can filter by PO number, status or supplier name. For a single PO it also lists its order lines.';
    }

    public function parameters(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'po_number' => ['type' => 'string', 'description' => 'A PO number such as PO-2026-0007, or part of one.'],
                'status' => ['type' => 'string', 'enum' => self::statuses(), 'description' => 'Only purchase orders in this status.'],
                'supplier' => ['type' => 'string', 'description' => 'Part of a supplier name.'],
                'limit' => ['type' => 'integer', 'minimum' => 1, 'maximum' => 10, 'description' => 'How many purchase orders to return (default 5).'],
            ],
        ];
    }

    public function rules(): array
    {
        return [
            'po_number' => ['nullable', 'string', 'regex:/^[A-Za-z0-9-]{2,30}$/'],
            'status' => ['nullable', Rule::in(self::statuses())],
            'supplier' => ['nullable', 'string', 'max:100'],
            'limit' => ['nullable', 'integer', 'between:1,10'],
        ];
    }

    /** Every status the live database accepts (target flow plus the legacy ones), as on the PO page. */
    private static function statuses(): array
    {
        return array_values(array_unique(array_merge(PurchaseOrderStatus::ALL, PurchaseOrderStatus::LEGACY_CHECK)));
    }

    public function run(array $args): array
    {
        $poNumber = trim((string) ($args['po_number'] ?? ''));
        $supplier = trim((string) ($args['supplier'] ?? ''));
        $limit = (int) ($args['limit'] ?? self::DEFAULT_LIMIT);

        $query = PurchaseOrder::query();
        if ($poNumber !== '') {
            $query->whereRaw("lower(po_number) like ? escape '\\'", [$this->like($poNumber)]);
        }
        if (! empty($args['status'])) {
            $query->where('status', $args['status']);
        }
        if ($supplier !== '') {
            $query->whereHas('supplier', fn ($s) => $s->whereRaw("lower(name) like ? escape '\\'", [$this->like($supplier)]));
        }

        // Totals cover every match, not only the rows shown.
        $total = (clone $query)->count();
        $value = (float) (clone $query)->sum('total_amount');
        $byStatus = (clone $query)->reorder()->selectRaw('status, count(*) as n')->groupBy('status')->orderBy('status')
            ->pluck('n', 'status')->map(fn ($n) => (int) $n)->all();

        $rows = (clone $query)
            ->select(['id', 'po_number', 'status', 'total_amount', 'order_date', 'expected_delivery', 'vendor_confirmation_status', 'supplier_id', 'procurement_request_id', 'created_at'])
            ->with(['supplier:supplier_id,name', 'request:id,request_number,product_name,priority'])
            ->withCount('lines')
            ->withSum('lines as ordered_quantity', 'quantity')
            ->withSum('lines as received_quantity', 'received_quantity')
            ->orderByDesc('created_at')->orderByDesc('id')
            ->limit($limit)
            ->get();

        $items = $rows->map(fn (PurchaseOrder $po) => [
            'po_number' => $po->po_number,
            'status' => $po->status,
            'supplier' => $po->supplier?->name,
            'total_amount' => $po->total_amount === null ? null : (float) $po->total_amount,
            'order_date' => $po->order_date?->format('Y-m-d'),
            'expected_delivery' => $po->expected_delivery?->format('Y-m-d'),
            'vendor_confirmation' => $po->vendor_confirmation_status,
            'request_number' => $po->request?->request_number,
            'product' => $po->request?->product_name,
            'priority' => $po->request?->priority,
            'lines' => (int) $po->lines_count,
            'ordered_quantity' => (float) ($po->ordered_quantity ?? 0),
            'received_quantity' => (float) ($po->received_quantity ?? 0),
        ])->all();

        $result = ['total' => $total, 'shown' => count($items), 'total_value' => $value, 'by_status' => $byStatus, 'items' => $items];

        if ($poNumber !== '' && $total === 1 && count($items) === 1) {
            $lines = $rows->first()->lines()->limit(self::MAX_LINES)->get(['item_description', 'quantity', 'received_quantity']);
            $result['detail'] = ['lines_shown' => $lines->count(), 'lines' => $lines->map(fn ($l) => [
                'item' => $l->item_description,
                'quantity' => (float) $l->quantity,
                'received_quantity' => (float) ($l->received_quantity ?? 0),
            ])->all()];
        }

        return $result;
    }

    /** Lower-cased, wildcard-escaped LIKE pattern (matches PostgreSQL and SQLite). */
    private function like(string $term): string
    {
        return '%'.addcslashes(mb_strtolower($term), '%_\\').'%';
    }

    public function actions(array $args, array $data): array
    {
        $onTheWay = [PurchaseOrderStatus::DISPATCHED, PurchaseOrderStatus::OUT_FOR_DELIVERY, PurchaseOrderStatus::DELIVERED];

        return in_array($args['status'] ?? null, $onTheWay, true) ? ['purchase_orders', 'deliveries'] : ['purchase_orders'];
    }
}
