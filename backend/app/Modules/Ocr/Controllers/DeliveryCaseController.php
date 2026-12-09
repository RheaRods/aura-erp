<?php

namespace App\Modules\Ocr\Controllers;

use App\Modules\Ocr\Requests\AddCommitmentRequest;
use App\Modules\Ocr\Requests\CaseReasonRequest;
use App\Modules\Ocr\Requests\ClearBlockedRequest;
use App\Modules\Ocr\Requests\FulfilCommitmentRequest;
use App\Modules\Ocr\Requests\OpenCaseRequest;
use App\Modules\Ocr\Requests\OwnerDecisionRequest;
use App\Modules\Ocr\Requests\RecordResponseRequest;
use App\Modules\Ocr\Requests\SendCaseEmailRequest;
use App\Modules\Ocr\Requests\SettleCaseRequest;
use App\Modules\Ocr\Services\BlockedStockService;
use App\Modules\Ocr\Services\DeliveryCaseService;
use App\Modules\Ocr\Services\ExceptionFinder;
use App\Modules\Ocr\Services\SupplierReplyMonitor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;

/** Thin controller: checks the input, asks the services, returns JSON. The rules live in Services/. */
class DeliveryCaseController extends Controller
{
    public function __construct(
        private DeliveryCaseService $cases,
        private ExceptionFinder $finder,
        private BlockedStockService $blocked,
    ) {
    }

    // ---- reading

    public function index(): JsonResponse
    {
        return response()->json($this->cases->all());
    }

    /** Problems that have no case yet, read from the goods receipts and the PO lines. */
    public function candidates(): JsonResponse
    {
        return response()->json($this->cases->candidates());
    }

    public function forOwner(): JsonResponse
    {
        return response()->json($this->cases->forOwner());
    }

    public function show(int $case): JsonResponse
    {
        return response()->json($this->cases->find($case));
    }

    /** Why one bill is on hold, line by line, for the matching screen. */
    public function invoiceExceptions(int $invoice): JsonResponse
    {
        return response()->json($this->finder->forInvoice($invoice));
    }

    /** Everything being held apart because it failed inspection. */
    public function blockedStock(Request $request): JsonResponse
    {
        return response()->json($this->blocked->all($request->boolean('open_only')));
    }

    // ---- the case

    public function store(OpenCaseRequest $request): JsonResponse
    {
        return response()->json($this->cases->open($request->validated()), 201);
    }

    /** The wording AURA suggests. Nothing is sent by this call. */
    public function draftEmail(Request $request, int $case): JsonResponse
    {
        $purpose = (string) $request->query('purpose', 'enquiry');

        return response()->json($this->cases->draftEmail($case, in_array($purpose, ['enquiry', 'follow_up', 'cancellation', 'other'], true) ? $purpose : 'enquiry'));
    }

    /** Sends the wording the manager approved. Fails loudly if the mail server did not take it. */
    public function sendEmail(SendCaseEmailRequest $request, int $case): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->sendEmail($case, $d['subject'], $d['body'], $d['purpose'] ?? 'enquiry', $d['approved_by'] ?? null));
    }

    /** What the supplier wrote back, typed in by the manager. */
    public function recordResponse(RecordResponseRequest $request, int $case): JsonResponse
    {
        $d = $request->validated();
        $out = $this->cases->recordResponse($case, $d, $d['recorded_by'] ?? null);

        // When the manager worked from a reply AURA read out of the mailbox, that reply is now dealt with.
        // It is marked only after the response is safely recorded, so a failure leaves it still asking.
        if (! empty($d['reply_id'])) {
            $out = $this->cases->markReply($case, (int) $d['reply_id'], 'recorded', $d['recorded_by'] ?? null);
        }

        return response()->json($out);
    }

    /** Reads the mailbox now, rather than waiting for the schedule. */
    public function checkReplies(SupplierReplyMonitor $monitor): JsonResponse
    {
        if (! $monitor->enabled()) {
            return response()->json([
                'checked' => 0, 'matched' => 0, 'added' => 0,
                'message' => 'Reading the mailbox is switched off. Set OCR_IMAP_ENABLED=true in backend/.env.',
            ]);
        }
        $r = $monitor->check();

        if ($r['added'] > 0) {
            // Name the supplier and the order, so the manager knows which case to open without hunting.
            $r['message'] = $this->whoReplied($r['added']);
        } elseif ($r['matched'] > 0) {
            $r['message'] = 'Nothing new since the last check.';
        } else {
            $r['message'] = 'No supplier replies found yet.'.($r['why'] ? ' '.$r['why'] : '');
        }

        return response()->json($r);
    }

    /** "Varca Wholesale Traders has replied about PO-2026-0007 (DC-2026-0007-1)." */
    private function whoReplied(int $added): string
    {
        $rows = DB::table('delivery_case_replies as r')
            ->join('delivery_cases as c', 'c.case_id', '=', 'r.case_id')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'c.supplier_id')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'c.po_id')
            ->where('r.status', 'suggested')
            ->orderByDesc('r.reply_id')->limit($added)
            ->get(['s.name as supplier', 'p.po_number', 'c.case_number']);

        if ($rows->isEmpty()) {
            return $added.' new reply(ies) found. Open the case to check each one.';
        }
        $who = $rows->map(fn ($r) => ($r->supplier ?? 'A supplier')
            .' about '.($r->po_number ?? 'an order').' ('.$r->case_number.')')->unique()->implode('; ');

        return ($rows->count() === 1 ? 'Reply received: ' : 'Replies received: ').$who
            .'. Open the case and check it before recording it.';
    }

    /** The manager says this email was not an answer, so it stops asking for attention. */
    public function ignoreReply(Request $request, int $case, int $reply): JsonResponse
    {
        return response()->json($this->cases->markReply($case, $reply, 'ignored', $request->input('by')));
    }

    public function addCommitment(AddCommitmentRequest $request, int $case): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->addCommitment($case, $d, $d['recorded_by'] ?? null));
    }

    public function acceptCommitment(Request $request, int $case, int $commitment): JsonResponse
    {
        return response()->json($this->cases->acceptCommitment($commitment, $request->input('by')));
    }

    public function cancelCommitment(CaseReasonRequest $request, int $case, int $commitment): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->cancelCommitment($commitment, $d['reason'], $d['by'] ?? null));
    }

    /** What actually arrived or was collected, not what was promised. */
    public function fulfilCommitment(FulfilCommitmentRequest $request, int $case, int $commitment): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->fulfilCommitment($commitment, $d, $d['by'] ?? null));
    }

    /** Records what happened to goods being held: collected, returned or written off. */
    public function clearBlocked(ClearBlockedRequest $request, int $case, int $blocked): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->clearBlocked($blocked, (float) $d['quantity'], $d['status'], $d['notes'] ?? null, $d['by'] ?? null));
    }

    public function escalate(Request $request, int $case): JsonResponse
    {
        $d = $request->validate(['note' => ['nullable', 'string', 'max:1000'], 'by' => ['nullable', 'string', 'max:120']]);

        return response()->json($this->cases->escalate($case, $d['note'] ?? null, $d['by'] ?? null));
    }

    public function decide(OwnerDecisionRequest $request, int $case): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->ownerDecide($case, $d['decision'], $d['reason'], $d['decided_by'] ?? null));
    }

    public function settle(SettleCaseRequest $request, int $case): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->settle($case, $d['settlement_type'], $d['reference'] ?? null,
            isset($d['amount']) ? (float) $d['amount'] : null, $d['recorded_by'] ?? null));
    }

    public function close(CaseReasonRequest $request, int $case): JsonResponse
    {
        $d = $request->validated();

        return response()->json($this->cases->close($case, $d['reason'], $d['by'] ?? null));
    }

    /** Corrects a quantity typed in wrongly. The old value stays in the history. */
    public function correct(Request $request, int $case): JsonResponse
    {
        $d = $request->validate([
            'field' => ['required', 'string', 'in:quantity_received,quantity_accepted,quantity_damaged,quantity_outstanding,quantity_invoiced'],
            'value' => ['required', 'numeric', 'min:0'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
            'by' => ['nullable', 'string', 'max:120'],
        ]);

        return response()->json($this->cases->correctQuantity($case, $d['field'], (float) $d['value'], $d['reason'], $d['by'] ?? null));
    }
}