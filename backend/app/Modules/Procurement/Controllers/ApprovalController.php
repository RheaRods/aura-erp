<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\VendorResponse;
use App\Modules\Procurement\Support\OrderRequests;
use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Http\JsonResponse;

/** GET /api/procurement/approvals: everything waiting for a manager decision. */
class ApprovalController extends Controller
{
    public function index(): JsonResponse
    {
        $shortlists = ProcurementRequest::query()
            ->where('status', 'pending')
            ->whereHas('shortlist', fn ($q) => $q->where('status', 'proposed'))
            ->with([
                'product:product_id,product_name,unit_of_measure',
                'shortlist' => fn ($q) => $q->where('status', 'proposed')->orderBy('rank'),
                'shortlist.supplier:supplier_id,name,city',
            ])
            ->orderBy('created_at')
            ->get()
            ->map(function (ProcurementRequest $r) {
                $top = $r->shortlist->first();
                $price = (float) ($top?->scores['unit_price'] ?? 0);

                return [
                    'request' => $r->only(['id', 'request_number', 'product_name', 'quantity', 'priority', 'required_date', 'requested_by']),
                    'product' => $r->product,
                    'shortlist' => $r->shortlist,
                    'estimate' => round($price * (float) $r->quantity, 2),
                ];
            });

        $purchaseOrders = PurchaseOrder::query()
            ->where('status', PurchaseOrderStatus::PENDING_APPROVAL)
            ->with(['supplier:supplier_id,name', 'request:id,request_number,product_name,total_estimate,priority', 'lines'])
            ->orderBy('created_at')
            ->get()
            ->each(fn ($po) => $po->setAttribute('approved_amount', OrderRequests::approvedAmount($po)));

        $counterOffers = VendorResponse::query()
            ->whereIn('intent', VendorResponse::NEEDS_DECISION)
            ->whereNull('handled_at')
            ->whereHas('purchaseOrder', fn ($q) => $q->where('status', PurchaseOrderStatus::SENT))
            ->with(['supplier:supplier_id,name', 'purchaseOrder:id,po_number,total_amount,expected_delivery,procurement_request_id', 'purchaseOrder.lines:id,po_id,quantity,unit_price,item_description', 'purchaseOrder.request:id,request_number,total_estimate'])
            ->orderBy('received_at')
            ->get();
        VendorResponse::attachProposedDates($counterOffers);

        $replyChecks = VendorResponse::query()->awaitingCheck()
            ->whereHas('purchaseOrder', fn ($q) => $q->where('status', PurchaseOrderStatus::SENT))
            ->with(['supplier:supplier_id,name', 'purchaseOrder:id,po_number,total_amount'])
            ->orderBy('received_at')
            ->get();
        VendorResponse::attachChecks($replyChecks);

        return response()->json([
            'shortlists' => $shortlists,
            'purchase_orders' => $purchaseOrders,
            'counter_offers' => $counterOffers,
            'reply_checks' => $replyChecks,
            'total' => $shortlists->count() + $purchaseOrders->count() + $counterOffers->count() + $replyChecks->count(),
        ]);
    }
}
