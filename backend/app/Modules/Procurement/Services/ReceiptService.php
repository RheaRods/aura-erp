<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\GoodsReceipt;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use App\Modules\Procurement\Support\PurchaseOrderStatus as S;
use Illuminate\Support\Facades\DB;

/** Goods receipt + delivery review per PO line (flow steps 15–16). */
class ReceiptService
{
    public const RECEIVABLE = [S::CONFIRMED, S::DISPATCHED, S::OUT_FOR_DELIVERY, S::DELIVERED];

    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly ApprovalRules $rules,
        private readonly AuditLogger $audit,
        private readonly SupplierHistoryRecorder $history,
    ) {}

    public function record(PurchaseOrder $po, array $data): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return DB::transaction(function () use ($po, $data) {
            $po = PurchaseOrder::query()->with(['lines', 'request'])->lockForUpdate()->findOrFail($po->id);
            if (! in_array($po->status, self::RECEIVABLE, true)) {
                throw new ProcurementException("{$po->po_number} is {$po->status}; goods can be received once the supplier has confirmed.");
            }
            $line = $po->lines->firstWhere('id', $data['po_line_id'])
                ?? throw new ProcurementException('That line does not belong to this PO.');

            $received = (float) $data['quantity_received'];
            $damaged = (float) ($data['damaged_qty'] ?? 0);
            if ($damaged > $received) {
                throw new ProcurementException('Damaged quantity cannot be more than the quantity received.');
            }
            // Accounts pays for what was accepted, so damaged goods never count as accepted.
            $accepted = (float) ($data['quantity_accepted'] ?? round($received - $damaged, 4));
            if (round($accepted + $damaged - $received, 4) > 0) {
                throw new ProcurementException('Accepted and damaged together cannot be more than the quantity received.');
            }
            if ($data['condition'] !== 'good' && $damaged <= 0) {
                throw new ProcurementException('Enter how many are damaged.');
            }
            $outstanding = max(0, (float) $line->quantity - (float) $line->received_quantity);

            $receipt = GoodsReceipt::create([
                'po_id' => $po->id,
                'po_line_id' => $line->id,
                'quantity_received' => $received,
                'quantity_accepted' => $accepted,
                'is_over_receipt' => $received > $outstanding,
                'received_by' => $this->actingUser->id(),
                'received_date' => now()->toDateString(),
                'notes' => $data['notes'] ?? null,
                'condition' => $data['condition'],
                'damaged_qty' => $damaged,
                'wrong_brand' => (bool) ($data['wrong_brand'] ?? false),
                'rating' => $data['rating'] ?? null,
                'review_comments' => $data['review_comments'] ?? null,
            ]);

            $line->update(['received_quantity' => (float) $line->received_quantity + $received]);

            // Delivered only when EVERY line is fully received. A partial
            // receipt keeps (or moves) the PO to out_for_delivery; the UI
            // shows it as "partially received".
            $po->load('lines');
            $fullyReceived = $po->lines->every(fn ($l) => (float) $l->received_quantity >= (float) $l->quantity);
            $target = $fullyReceived ? S::DELIVERED : S::OUT_FOR_DELIVERY;
            if ($po->status !== $target && S::canTransition($po->status, $target)) {
                $old = $po->status;
                $po->fill(['status' => $target])->save();
                $this->audit->log('DELIVERY_STATUS', 'purchase_order', $po->id, ['status' => $old], [
                    'status' => $target, 'via' => 'goods_receipt', 'fully_received' => $fullyReceived,
                ]);
            }

            $this->audit->log('GOODS_RECEIVED', 'goods_receipt', $receipt->id, null, [
                'po_id' => $po->id, 'po_number' => $po->po_number, 'po_line_id' => $line->id,
                'quantity_received' => $received, 'quantity_accepted' => $accepted, 'damaged_qty' => $damaged,
                'condition' => $receipt->condition, 'wrong_brand' => $receipt->wrong_brand, 'rating' => $receipt->rating,
                'is_over_receipt' => $receipt->is_over_receipt,
            ]);

            $historyId = $this->history->recordReceipt($po, $line->fresh(), $receipt);

            // Every line fully received -> the request is fulfilled.
            if ($po->procurement_request_id && $fullyReceived) {
                $request = ProcurementRequest::query()->lockForUpdate()->find($po->procurement_request_id);
                if ($request && $request->status !== 'fulfilled') {
                    $request->update(['status' => 'fulfilled']);
                    $this->audit->log('REQUEST_FULFILLED', 'procurement_request', $request->id, ['status' => 'approved'], ['status' => 'fulfilled', 'po_number' => $po->po_number]);
                }
            }

            return ['receipt' => $receipt, 'purchase_order' => $po->fresh(['lines', 'goodsReceipts']), 'history_id' => $historyId];
        });
    }
}
