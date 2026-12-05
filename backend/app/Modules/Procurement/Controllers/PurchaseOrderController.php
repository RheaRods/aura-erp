<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\VendorResponse;
use App\Modules\Procurement\Requests\DecisionRequest;
use App\Modules\Procurement\Requests\RecordVendorResponseRequest;
use App\Modules\Procurement\Requests\StoreGoodsReceiptRequest;
use App\Modules\Procurement\Requests\UpdatePurchaseOrderRequest;
use App\Modules\Procurement\Services\Agents\AiEmailService;
use App\Modules\Procurement\Services\InvoiceLookup;
use App\Modules\Procurement\Services\SupplierPromises;
use App\Modules\Procurement\Support\OrderRequests;
use App\Modules\Procurement\Services\PurchaseOrderService;
use App\Modules\Procurement\Services\ReceiptService;
use App\Modules\Procurement\Services\SupplierMailer;
use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PurchaseOrderController extends Controller
{
    /** Tab stages: Purchase Orders vs Deliveries & Receipts. */
    private const STAGES = [
        'orders' => ['draft', 'pending_approval', 'approved', 'sent', 'confirmed', 'declined', 'cancelled'],
        'deliveries' => ['confirmed', 'dispatched', 'out_for_delivery', 'delivered', 'closed'],
    ];

    public function __construct(private readonly PurchaseOrderService $service) {}

    public function index(Request $request): JsonResponse
    {
        $v = $request->validate([
            'status' => ['nullable', Rule::in(array_merge(PurchaseOrderStatus::ALL, PurchaseOrderStatus::LEGACY_CHECK))],
            'stage' => ['nullable', Rule::in(array_keys(self::STAGES))],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $page = PurchaseOrder::query()
            ->with(['supplier:supplier_id,name,city', 'request:id,request_number,priority,product_name', 'dispatchAttempts', 'lines:id,po_id,line_number,item_description,quantity,received_quantity'])
            ->withCount(['vendorResponses as pending_decisions_count' => fn ($q) => $q->whereIn('intent', ['counter', 'partial'])->whereNull('handled_at'),
                'vendorResponses as pending_checks_count' => fn ($q) => $q->awaitingCheck()])
            ->addSelect(['invoice_status' => InvoiceLookup::worstStatus()])
            ->when($v['status'] ?? null, fn ($q, $s) => $q->where('status', $s))
            ->when($v['stage'] ?? null, fn ($q, $st) => $q->whereIn('status', self::STAGES[$st]))
            ->orderByDesc('created_at')
            ->paginate($v['per_page'] ?? 50);

        return response()->json([
            'data' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function show(PurchaseOrder $purchaseOrder, AiEmailService $ai, SupplierMailer $mailer, InvoiceLookup $invoices, SupplierPromises $promises): JsonResponse
    {
        $purchaseOrder->load([
            'lines.product:product_id,sku,product_name,unit_of_measure,selling_price,reorder_level,status',
            'supplier:supplier_id,name,city,email,phone',
            'request:id,request_number,priority,product_name,quantity,total_estimate,required_date,status,requested_by,request_type,category,brand,unit_of_measure,product_id',
            'dispatchAttempts', 'vendorResponses', 'goodsReceipts',
        ]);
        VendorResponse::attachProposedDates($purchaseOrder->vendorResponses);
        VendorResponse::attachChecks($purchaseOrder->vendorResponses);
        $names = DB::table('user_profiles')
            ->whereIn('id', array_filter([$purchaseOrder->created_by, $purchaseOrder->approved_by]))
            ->pluck('full_name', 'id');

        $unsent = in_array($purchaseOrder->status, ['draft', 'approved'], true);

        return response()->json([
            'purchase_order' => $purchaseOrder,
            'mail' => $mailer->delivery($purchaseOrder->supplier?->email) + [
                'standard' => $unsent ? $mailer->standardEmail($purchaseOrder) : null,
                'emailed_attempt_ids' => $purchaseOrder->dispatchAttempts->isEmpty() ? [] : AuditLog::emailedAttemptIds([$purchaseOrder->id]),
                'automation' => config('procurement.automation'),
                'asked_at' => $purchaseOrder->status === 'sent' ? AuditLog::query()->where('entity_id', $purchaseOrder->id)->where('action', 'SUPPLIER_ASKED')->max('created_at') : null,
            ],
            'approved_amount' => OrderRequests::approvedAmount($purchaseOrder), // all its items together
            'created_by_name' => $names[$purchaseOrder->created_by] ?? null,
            'approved_by_name' => $names[$purchaseOrder->approved_by] ?? null,
            'invoices' => in_array($purchaseOrder->status, self::STAGES['deliveries'], true) ? $invoices->forOrder($purchaseOrder) : [],
            'supplier_promises' => in_array($purchaseOrder->status, self::STAGES['deliveries'], true) ? (object) $promises->forOrder($purchaseOrder) : (object) [],
            'ai_email_draft' => $unsent ? $ai->latestDraft($purchaseOrder) : null,
        ]);
    }

    public function update(UpdatePurchaseOrderRequest $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        return response()->json($this->service->update($purchaseOrder, $request->validated()));
    }

    public function approve(DecisionRequest $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        return response()->json($this->service->approve($purchaseOrder, $request->validated('comment')));
    }

    public function reject(DecisionRequest $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $next = $this->service->reject($purchaseOrder, $request->validated('comment'));

        return response()->json(['status' => 'cancelled', 'fallback_po' => $next]);
    }

    public function send(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $v = $request->validate([
            'email' => ['nullable', 'array'],
            'email.subject' => ['required_with:email', 'string', 'max:200'],
            'email.body' => ['required_with:email', 'string', 'max:10000'],
        ]);

        return response()->json($this->service->markSent($purchaseOrder, $v['email'] ?? null));
    }

    /** Email it to the supplier (or the test inbox) with Confirm / Decline links. */
    public function email(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $v = $request->validate([
            'subject' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:10000'],
        ]);

        return response()->json($this->service->sendByEmail($purchaseOrder, $v));
    }

    public function recordResponse(RecordVendorResponseRequest $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        return response()->json($this->service->recordResponse($purchaseOrder, $request->validated()), 201);
    }

    public function askSupplier(PurchaseOrder $purchaseOrder): JsonResponse
    {
        return response()->json($this->service->askSupplier($purchaseOrder));
    }

    public function reopen(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $v = $request->validate(['comment' => ['required', 'string', 'min:3', 'max:1000']]);

        return response()->json($this->service->reopen($purchaseOrder, $v['comment']));
    }

    /** The rest of a confirmed order (or all of it) isn't coming. */
    public function cancelRest(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $v = $request->validate(['comment' => ['required', 'string', 'min:3', 'max:1000']]);

        return response()->json($this->service->cancelRest($purchaseOrder, $v['comment']));
    }

    public function timeout(PurchaseOrder $purchaseOrder): JsonResponse
    {
        return response()->json($this->service->markTimedOut($purchaseOrder));
    }

    public function receipt(StoreGoodsReceiptRequest $request, PurchaseOrder $purchaseOrder, ReceiptService $receipts): JsonResponse
    {
        return response()->json($receipts->record($purchaseOrder, $request->validated()), 201);
    }

    public function deliveryStatus(Request $request, PurchaseOrder $purchaseOrder): JsonResponse
    {
        $v = $request->validate(['status' => ['required', Rule::in(['dispatched', 'out_for_delivery', 'delivered'])]]);

        return response()->json($this->service->updateDeliveryStatus($purchaseOrder, $v['status']));
    }
}
