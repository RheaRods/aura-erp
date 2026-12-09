<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\GoodsReceipt;
use App\Modules\Procurement\Models\PoDispatchAttempt;
use App\Modules\Procurement\Models\PoLine;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\ProcurementShortlist;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\VendorResponse;
use App\Modules\Procurement\Services\Agents\AiEmailService;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\BusinessHours;
use App\Modules\Procurement\Support\NumberGenerator;
use App\Modules\Procurement\Support\OrderRequests;
use App\Modules\Procurement\Support\ProcurementException;
use App\Modules\Procurement\Support\PurchaseOrderStatus as S;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Purchase order lifecycle (flow steps 8–14, by hand in P2):
 * draft → (approval) → sent → vendor reply → confirmed / declined → fallback
 * → dispatched → out_for_delivery → delivered.
 */
class PurchaseOrderService
{
    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly ApprovalRules $rules,
        private readonly NumberGenerator $numbers,
        private readonly AuditLogger $audit,
        private readonly AiEmailService $ai,
        private readonly SupplierMailer $mailer,
    ) {}

    // ------------------------------------------------------------------ draft

    /**
     * The item of a shortlist rank, on an order to that supplier: added to an unsent order the
     * supplier already has (one supplier, one order), or a new draft PO. $approvedBy set = already
     * approved (satisfies trg_po_approval_before_send); null = needs approval.
     */
    public function createDraftForRank(
        ProcurementRequest $request,
        ProcurementShortlist $row,
        ?string $approvedBy,
        $approvedAt,
        bool $autoApproved,
    ): PurchaseOrder {
        $request->loadMissing('product');
        $unitPrice = round((float) ($row->scores['unit_price'] ?? 0), 2);
        $quantity = (float) $request->quantity;
        $status = $approvedBy ? S::DRAFT : S::PENDING_APPROVAL;
        // They may have said they can't deliver before a later day: don't order for an earlier one.
        $expected = max($request->required_date?->toDateString(), PriceRequestService::offeredDelivery($request->id, $row->supplier_id));
        $line = [
            'item_description' => $request->product?->product_name ?? $request->product_name ?? $request->title,
            'product_id' => $request->product_id,
            'quantity' => $quantity,
            'unit_price' => $unitPrice,
            'received_quantity' => 0,
        ] + (OrderRequests::linked() ? ['procurement_request_id' => $request->id] : []);

        if ($open = $this->openOrderFor((int) $row->supplier_id, $request)) {
            return $this->addLine($open, $request, $row, $line, $approvedBy, $expected);
        }

        $po = PurchaseOrder::create([
            'po_number' => $this->numbers->poNumber(),
            'procurement_request_id' => $request->id,
            'supplier_id' => $row->supplier_id,
            'vendor_id' => null,
            'status' => $status,
            'total_amount' => round($unitPrice * $quantity, 2),
            'order_date' => now()->toDateString(),
            'expected_delivery' => $expected,
            // a fallback can be created by an automatic step
            'created_by' => $this->actingUser->isConfigured() ? $this->actingUser->id() : $request->requested_by,
            'approved_by' => $approvedBy,
            'approved_at' => $approvedBy ? $approvedAt : null,
            'created_via' => $row->source, // 'ai' when the AI top 3 was saved unchanged
            'vendor_confirmation_status' => 'pending',
        ]);

        PoLine::create(['po_id' => $po->id, 'line_number' => 1] + $line);

        $this->audit->log($row->rank === 1 ? 'PO_DRAFT_CREATED' : 'PO_FALLBACK_CREATED', 'purchase_order', $po->id, null, [
            'po_number' => $po->po_number,
            'request_id' => $request->id,
            'rank' => $row->rank,
            'supplier_id' => $row->supplier_id,
            'total_amount' => (float) $po->total_amount,
            'status' => $status,
            'auto_approved' => $autoApproved,
        ]);

        return $po;
    }

    /**
     * An order to this supplier that is not sent yet, so another item can join it. New items
     * (not yet in the item master) keep an order of their own: adding them to the item master
     * works on their whole order.
     */
    private function openOrderFor(int $supplierId, ProcurementRequest $request): ?PurchaseOrder
    {
        if (! OrderRequests::linked() || $request->request_type === 'new_item') {
            return null;
        }

        return PurchaseOrder::query()->with(['lines', 'request'])->lockForUpdate()
            ->where('supplier_id', $supplierId)
            ->whereIn('status', [S::DRAFT, S::PENDING_APPROVAL, S::APPROVED])
            ->whereHas('request', fn ($q) => $q->where(fn ($w) => $w->whereNull('request_type')->orWhere('request_type', '!=', 'new_item')))
            ->orderBy('created_at')->first();
    }

    /** Adds the item as the next line. A bigger order than was approved, or an item not approved yet, needs approval again. */
    private function addLine(PurchaseOrder $po, ProcurementRequest $request, ProcurementShortlist $row, array $line, ?string $approvedBy, ?string $expected): PurchaseOrder
    {
        $old = ['status' => $po->status, 'total_amount' => (float) $po->total_amount, 'expected_delivery' => $po->expected_delivery?->toDateString()];
        PoLine::create(['po_id' => $po->id, 'line_number' => (int) $po->lines->max('line_number') + 1] + $line);
        $po->load('lines');
        $po->total_amount = $this->linesTotal($po);
        // One delivery brings everything, so it comes on the latest date any item needs.
        if ($expected && (! $po->expected_delivery || $expected > $po->expected_delivery->toDateString())) {
            $po->expected_delivery = $expected;
        }
        $reapproval = false;
        if ($po->approved_by && (! $approvedBy || ! $this->withinApproval($po, $po->approved_by))) {
            $po->approved_by = null;
            $po->approved_at = null;
            $po->status = S::PENDING_APPROVAL;
            $reapproval = true;
        }
        $po->save();

        $this->audit->log('PO_LINE_ADDED', 'purchase_order', $po->id, $old, [
            'po_number' => $po->po_number, 'request_id' => $request->id, 'rank' => $row->rank, 'supplier_id' => $row->supplier_id,
            'item' => $line['item_description'], 'quantity' => $line['quantity'], 'unit_price' => $line['unit_price'],
            'total_amount' => (float) $po->total_amount, 'status' => $po->status, 'needs_reapproval' => $reapproval,
            'expected_delivery' => $po->expected_delivery?->toDateString(),
        ]);

        return $po;
    }

    /** Edit a PO before it is sent: expected delivery and line qty / price. */
    public function update(PurchaseOrder $po, array $data): PurchaseOrder
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return DB::transaction(function () use ($po, $data) {
            $po = $this->lock($po);
            if (! in_array($po->status, [S::DRAFT, S::PENDING_APPROVAL, S::APPROVED], true)) {
                throw new ProcurementException("{$po->po_number} is {$po->status}; only unsent POs can be edited.");
            }
            $old = ['expected_delivery' => $po->expected_delivery?->toDateString(), 'total_amount' => (float) $po->total_amount,
                'lines' => $po->lines->map->only(['id', 'quantity', 'unit_price'])->all()];

            if (array_key_exists('expected_delivery', $data)) {
                $po->expected_delivery = $data['expected_delivery'];
            }
            foreach ($data['lines'] ?? [] as $change) {
                $line = $po->lines->firstWhere('id', $change['id']);
                if (! $line) {
                    throw new ProcurementException('A line does not belong to this PO.');
                }
                $line->fill(array_intersect_key($change, array_flip(['quantity', 'unit_price'])))->save();
            }
            $po->load('lines');
            $po->total_amount = $this->linesTotal($po);

            // Raising the total past the approval needs a fresh approval.
            $reapproval = false;
            if ($po->approved_by && ! $this->withinApproval($po, $po->approved_by)) {
                $po->approved_by = null;
                $po->approved_at = null;
                $po->status = S::PENDING_APPROVAL;
                $reapproval = true;
            }
            $po->save();

            $this->audit->log('PO_UPDATED', 'purchase_order', $po->id, $old, [
                'expected_delivery' => $po->expected_delivery?->toDateString(),
                'total_amount' => (float) $po->total_amount,
                'lines' => $po->lines->map->only(['id', 'quantity', 'unit_price'])->all(),
                'needs_reapproval' => $reapproval,
            ]);

            return $po->fresh(['lines']);
        });
    }

    // --------------------------------------------------------------- approval

    public function approve(PurchaseOrder $po, ?string $comment): PurchaseOrder
    {
        return DB::transaction(function () use ($po, $comment) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::PENDING_APPROVAL]);
            $this->rules->assertCanApprove((float) $po->total_amount, $po->request?->requested_by, 'purchase order');

            $this->transition($po, S::APPROVED, ['approved_by' => $this->actingUser->id(), 'approved_at' => now()]);
            $this->audit->log('PO_APPROVED', 'purchase_order', $po->id, ['status' => S::PENDING_APPROVAL], ['status' => S::APPROVED, 'comment' => $comment]);

            return $po;
        });
    }

    /** Manager rejects an unsent PO (e.g. a fallback that costs too much): move on to the next rank. */
    public function reject(PurchaseOrder $po, string $comment): ?PurchaseOrder
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        return DB::transaction(function () use ($po, $comment) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::PENDING_APPROVAL, S::DRAFT, S::APPROVED]);
            $old = $po->status;
            $this->transition($po, S::CANCELLED, ['cancellation_reason' => $comment]);
            $this->audit->log('PO_REJECTED', 'purchase_order', $po->id, ['status' => $old], ['status' => S::CANCELLED, 'comment' => $comment]);

            return $this->fallbackAll($po, "PO {$po->po_number} rejected by manager");
        });
    }

    // ------------------------------------------------------------------- send

    /**
     * "Mark as sent": sent outside the system (phone, WhatsApp). Starts the reply clock.
     * $email: {subject, body} as finally edited, kept in the audit trail.
     */
    public function markSent(PurchaseOrder $po, ?array $email = null): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return $this->dispatch($po, $email, viaEmail: false);
    }

    /** Email the order with Confirm / Decline links, and start the reply clock. */
    public function sendByEmail(PurchaseOrder $po, array $email): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return $this->dispatch($po, $email, viaEmail: true);
    }

    private function dispatch(PurchaseOrder $po, ?array $email, bool $viaEmail, ?string $writtenBy = null): array
    {
        return DB::transaction(function () use ($po, $email, $viaEmail, $writtenBy) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::DRAFT, S::APPROVED]);
            $draft = $email ? $this->ai->latestDraft($po) : null;
            if (! $po->approved_by) {
                throw new ProcurementException("{$po->po_number} has to be approved before it can be sent.");
            }
            if (! $po->supplier_id) {
                throw new ProcurementException("{$po->po_number} has no supplier.");
            }
            if (! $po->expected_delivery) {
                throw new ProcurementException('Set an expected delivery date before sending.');
            }
            foreach ($po->lines as $line) {
                if ((float) $line->unit_price <= 0 || (float) $line->quantity <= 0) {
                    throw new ProcurementException("Line {$line->line_number} needs a quantity and a unit price above 0.");
                }
            }

            $delivery = $viaEmail ? $this->mailer->delivery($po->supplier?->email) : null;
            if ($delivery && ! $delivery['ready']) {
                throw new ProcurementException($delivery['problem']);
            }

            $priority = $po->request?->priority ?? 'medium';
            $hours = (float) (config("procurement.reply_timeout_hours.{$priority}") ?? 3);
            $sentAt = CarbonImmutable::now();
            $deadline = (new BusinessHours)->addHours($sentAt, $hours);

            $this->transition($po, S::SENT);
            $attempt = PoDispatchAttempt::create([
                'po_id' => $po->id,
                'supplier_id' => $po->supplier_id,
                'rank' => $this->rankOf($po),
                'sent_at' => $sentAt,
                'deadline_at' => $deadline,
                'outcome' => 'pending',
            ]);

            $this->audit->log('PO_SENT', 'purchase_order', $po->id, ['status' => S::DRAFT], [
                'status' => S::SENT, 'channel' => $viaEmail ? 'email' : 'outside_system', 'attempt_id' => $attempt->id,
                'priority' => $priority, 'reply_window_business_hours' => $hours, 'deadline_at' => $deadline->toIso8601String(),
            ] + ($delivery ? ['delivery' => ['mode' => $delivery['mode'], 'to' => $delivery['to']]] : []) + ($email ? ['email' => $email + ['written_by' => match (true) {
                $writtenBy !== null => $writtenBy,
                ! $draft => 'person',
                $draft['subject'] === $email['subject'] && $draft['body'] === $email['body'] => 'ai',
                default => 'ai_edited',
            }]] : []));

            // Last, so a failed email undoes everything above and the PO stays unsent.
            if ($viaEmail) {
                $this->mailer->sendOrder($po, $attempt, $email['subject'], $email['body']);
            }

            return ['purchase_order' => $po->fresh(['lines']), 'attempt' => $attempt, 'delivery' => $delivery];
        });
    }

    /** Halfway reminder for an emailed order (scheduler). */
    public function remind(PoDispatchAttempt $attempt): void
    {
        DB::transaction(function () use ($attempt) {
            [$po, $attempt] = $this->lockOpenAttempt($attempt);
            if ($attempt->reminder_sent_at || $po->vendorResponses()->exists()) {
                throw new ProcurementException("{$po->po_number} doesn't need a reminder any more.");
            }
            $attempt->update(['reminder_sent_at' => now()]);
            $this->audit->log('PO_REMINDER_SENT', 'purchase_order', $po->id, null, ['attempt_id' => $attempt->id, 'deadline_at' => $attempt->deadline_at->toIso8601String()]);
            $this->mailer->sendReminder($po, $attempt);
        });
    }

    // ---------------------------------------------------------------- replies

    /**
     * Staff type in the supplier's reply. The form may have been filled from an AI
     * reading (ai_classification_id); if that one needs review, a manager records it.
     * A typed yes or no doesn't change the order: see VendorResponse::NEEDS_CHECK.
     */
    public function recordResponse(PurchaseOrder $po, array $data): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return DB::transaction(function () use ($po, $data) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::SENT]);
            $this->openAttempt($po);
            $this->assertNothingToCheck($po);
            $intent = $data['intent'];
            $read = isset($data['ai_classification_id']) ? $this->ai->classification($po, $data['ai_classification_id']) : null;
            if ($read['needs_review'] ?? false) {
                $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);
            }

            $items = $po->lines->count();
            if ($items > 1 && ($intent === 'partial' || ($intent === 'counter' && ! empty($data['counter_price'])))) {
                throw new ProcurementException("{$po->po_number} has {$items} items, so a new price or a smaller quantity can't be recorded for the whole order. "
                    .'Agree it with the supplier, then record Confirm or Decline. A new delivery date alone can be recorded.');
            }
            if ($intent === 'partial' && (float) $data['counter_qty'] >= (float) $po->lines->sum('quantity')) {
                throw new ProcurementException('A partial quantity must be less than the ordered quantity.');
            }

            $newDate = in_array($intent, VendorResponse::NEEDS_DECISION, true) ? ($data['new_delivery_date'] ?? null) : null;
            if ($newDate === $po->expected_delivery?->toDateString()) {
                $newDate = null; // the date already agreed
            }
            if ($intent === 'counter' && $newDate === null && empty($data['counter_price'])) {
                throw new ProcurementException('That is the delivery date already ordered. Enter another date, or their price.');
            }

            $needsDecision = in_array($intent, VendorResponse::NEEDS_DECISION, true);
            $needsCheck = in_array($intent, VendorResponse::NEEDS_CHECK, true);
            $open = $needsDecision || $needsCheck;
            $response = VendorResponse::create([
                'po_id' => $po->id,
                'supplier_id' => $po->supplier_id,
                'channel' => $data['channel'] ?? 'manual',
                'raw_text' => $data['notes'] ?? null,
                'intent' => $intent,
                'counter_price' => $intent === 'counter' ? ($data['counter_price'] ?? null) : null, // null = only another date
                'counter_qty' => $intent === 'partial' ? $data['counter_qty'] : null,
                'confidence' => $read['confidence'] ?? null, // the AI's, if it read the reply
                'handled_by' => $open ? null : $this->actingUser->id(),
                'handled_at' => $open ? null : now(),
                'received_at' => now(),
            ]);

            $this->audit->log('VENDOR_REPLIED', 'purchase_order', $po->id, null, [
                'response_id' => $response->id, 'intent' => $intent, 'channel' => $response->channel,
                'counter_price' => $response->counter_price, 'counter_qty' => $response->counter_qty,
                'new_delivery_date' => $newDate, // no column: decideResponse() reads it from here
                'needs_manager_decision' => $needsDecision, 'needs_check' => $needsCheck,
                'ai_classification_id' => $data['ai_classification_id'] ?? null,
                'ai_intent' => $read['intent'] ?? null,
            ]);

            return ['purchase_order' => $po->fresh(['lines']), 'response' => $response, 'fallback_po' => null];
        });
    }

    /** The supplier pressed Confirm or Decline on the page behind the email link. */
    public function supplierReplied(PoDispatchAttempt $attempt, string $intent, ?string $note): void
    {
        $next = DB::transaction(function () use ($attempt, $intent, $note) {
            [$po, $attempt] = $this->lockOpenAttempt($attempt);
            if ($po->vendorResponses()->awaitingDecision()->exists()) {
                throw new ProcurementException("A manager is looking at the supplier's offer for {$po->po_number}.");
            }
            $response = VendorResponse::create([
                'po_id' => $po->id, 'supplier_id' => $po->supplier_id, 'channel' => 'button', 'raw_text' => $note,
                'intent' => $intent, 'handled_at' => now(), 'received_at' => now(),
            ]);
            $this->audit->log('VENDOR_REPLIED', 'purchase_order', $po->id, null, [
                'response_id' => $response->id, 'intent' => $intent, 'channel' => 'button', 'decided_by' => 'supplier',
                'needs_manager_decision' => false,
            ]);
            // Their own answer settles what staff typed in before, right or wrong.
            foreach ($po->vendorResponses()->awaitingCheck()->get() as $typed) {
                $typed->update(['handled_at' => now()]);
                $this->audit->log('REPLY_CHECKED', 'purchase_order', $po->id, null, [
                    'response_id' => $typed->id, 'intent' => $typed->intent, 'decided_by' => 'supplier',
                    'result' => $typed->intent === $intent ? 'supplier' : 'mismatch',
                ]);
            }

            if ($intent === 'confirm') {
                $this->confirm($po, $attempt);

                return null;
            }

            return $this->closeAsDeclined($po, $attempt, 'declined', 'Supplier declined');
        });

        $this->emailNextSupplier($next);
    }

    /** Ask the supplier by email to press Confirm or Decline themselves. */
    public function askSupplier(PurchaseOrder $po): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return DB::transaction(function () use ($po) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::SENT]);
            $attempt = $this->openAttempt($po);
            $typed = $po->vendorResponses()->awaitingCheck()->first()
                ?? throw new ProcurementException("There is no typed-in answer to check for {$po->po_number}.");
            $delivery = $this->mailer->delivery($po->supplier?->email);
            $this->audit->log('SUPPLIER_ASKED', 'purchase_order', $po->id, null, [
                'response_id' => $typed->id, 'attempt_id' => $attempt->id, 'delivery' => ['mode' => $delivery['mode'], 'to' => $delivery['to']],
            ]);
            $this->mailer->sendCheck($po, $attempt, $typed->intent); // last, so a failed email undoes the log

            return ['purchase_order' => $po->fresh(['lines']), 'delivery' => $delivery];
        });
    }

    /** A manager checked a typed-in yes or no. $comment says how. If it is wrong, the order keeps waiting. */
    private function decideCheck(VendorResponse $typed, bool $right, ?string $comment): array
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);
        if (mb_strlen(trim((string) $comment)) < 3) {
            throw new ProcurementException('Write how you checked it, e.g. "called them" or "saw their email".');
        }
        $po = $this->lock($typed->purchaseOrder);
        $this->assertStatus($po, [S::SENT]);
        $attempt = $this->openAttempt($po);
        $typedBy = AuditLog::query()->where('entity_id', $po->id)->where('action', 'VENDOR_REPLIED')->get(['user_id', 'new_values'])
            ->first(fn ($a) => ($a->new_values['response_id'] ?? null) === $typed->id)?->user_id;
        if ($right && ! config('procurement.allow_self_approval') && $typedBy === $this->actingUser->id()) {
            throw new ProcurementException('You typed this answer in, so someone else has to check it.', 403);
        }

        $typed->update(['handled_by' => $this->actingUser->id(), 'handled_at' => now()]);
        $this->audit->log('REPLY_CHECKED', 'purchase_order', $po->id, null, [
            'response_id' => $typed->id, 'intent' => $typed->intent, 'result' => $right ? 'manager' : 'wrong', 'comment' => $comment,
        ]);
        $next = null;
        if ($right && $typed->intent === 'confirm') {
            $this->confirm($po, $attempt);
        } elseif ($right) {
            $next = $this->closeAsDeclined($po, $attempt, 'declined', 'Supplier declined');
        }

        return ['purchase_order' => $po->fresh(['lines']), 'fallback_po' => $next];
    }

    /** Confirmed because of a typed-in "yes" that turns out to be wrong: wait for the supplier again. */
    public function reopen(PurchaseOrder $po, string $comment): PurchaseOrder
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        return DB::transaction(function () use ($po, $comment) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::CONFIRMED]);
            $typed = $po->vendorResponses()->where('intent', 'confirm')->get();
            if ($typed->isEmpty() || $typed->contains('channel', 'button')) {
                throw new ProcurementException("The supplier confirmed {$po->po_number} themselves, so it can't be reopened.");
            }
            if (GoodsReceipt::query()->where('po_id', $po->id)->exists()) {
                throw new ProcurementException("Goods for {$po->po_number} have already arrived.");
            }
            $attempt = PoDispatchAttempt::query()->where('po_id', $po->id)->where('outcome', 'confirmed')->latest('created_at')->firstOrFail();

            $this->transition($po, S::SENT, ['vendor_confirmation_status' => 'pending', 'vendor_confirmed_at' => null]);
            $attempt->update(['outcome' => 'pending']);
            $this->audit->log('REPLY_CHECKED', 'purchase_order', $po->id, ['status' => S::CONFIRMED], [
                'status' => S::SENT, 'response_id' => $typed->last()->id, 'intent' => 'confirm', 'result' => 'wrong', 'comment' => $comment,
            ]);

            return $po->fresh(['lines']);
        });
    }

    /** Manager accepts or rejects a counter-offer (price and/or delivery date) or partial quantity, or checks a typed-in yes / no. */
    public function decideResponse(VendorResponse $response, string $decision, ?string $comment): array
    {
        return DB::transaction(function () use ($response, $decision, $comment) {
            $response = VendorResponse::query()->lockForUpdate()->findOrFail($response->id);
            if (in_array($response->intent, VendorResponse::NEEDS_CHECK, true) && ! $response->handled_at) {
                return $this->decideCheck($response, $decision === 'accept', $comment);
            }
            if (! in_array($response->intent, VendorResponse::NEEDS_DECISION, true) || $response->handled_at) {
                throw new ProcurementException('This reply does not need a decision (or was already decided).');
            }
            $po = $this->lock($response->purchaseOrder);
            $this->assertStatus($po, [S::SENT]);
            $attempt = $this->openAttempt($po);

            $next = null;
            $oldDate = $po->expected_delivery?->toDateString();
            $newDate = VendorResponse::proposedDates([$po->id])[$response->id] ?? null;
            if ($decision === 'accept') {
                $line = $po->lines->first();
                if ($response->intent === 'counter' && $response->counter_price !== null) {
                    $line->update(['unit_price' => $response->counter_price]);
                } elseif ($response->intent === 'partial') {
                    $line->update(['quantity' => $response->counter_qty]);
                }
                if ($newDate) {
                    $po->expected_delivery = $newDate;
                }
                $po->load('lines');
                $po->total_amount = $this->linesTotal($po);
                $this->rules->assertCanApprove((float) $po->total_amount, $po->request?->requested_by, 'counter-offer');
                $po->save();
                $this->confirm($po, $attempt);
            } else {
                $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);
                $next = $this->closeAsDeclined($po, $attempt, 'declined', "Counter-offer rejected: {$comment}");
            }

            $response->update(['handled_by' => $this->actingUser->id(), 'handled_at' => now()]);
            $this->audit->log($decision === 'accept' ? 'COUNTER_ACCEPTED' : 'COUNTER_REJECTED', 'purchase_order', $po->id, $newDate ? ['expected_delivery' => $oldDate] : null, [
                'response_id' => $response->id, 'intent' => $response->intent, 'comment' => $comment,
                'total_amount' => (float) $po->total_amount,
            ] + ($newDate ? ['proposed_delivery' => $newDate, 'expected_delivery' => $po->expected_delivery?->toDateString()] : []));

            return ['purchase_order' => $po->fresh(['lines']), 'fallback_po' => $next];
        });
    }

    /** No reply before the deadline, for an emailed order (scheduler). */
    public function timeOutAutomatically(PoDispatchAttempt $attempt): void
    {
        $next = DB::transaction(function () use ($attempt) {
            [$po, $attempt] = $this->lockOpenAttempt($attempt);
            if ($attempt->deadline_at->isFuture() || $po->vendorResponses()->exists()) {
                throw new ProcurementException("{$po->po_number} isn't out of time any more.");
            }

            return $this->closeAsDeclined($po, $attempt, 'timeout', 'No reply before the deadline');
        });

        $this->emailNextSupplier($next);
    }

    /** No reply before the deadline, marked by hand. */
    public function markTimedOut(PurchaseOrder $po): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return DB::transaction(function () use ($po) {
            $po = $this->lock($po);
            $this->assertStatus($po, [S::SENT]);
            $this->assertNothingToCheck($po);
            $attempt = $this->openAttempt($po);
            if ($attempt->deadline_at?->isFuture()) {
                $until = $attempt->deadline_at->copy()->setTimezone(config('procurement.business_hours.timezone'))->format('j M, g:i A');
                throw new ProcurementException("The supplier still has time to answer, until {$until}.");
            }
            $next = $this->closeAsDeclined($po, $attempt, 'timeout', 'No reply before the deadline');

            return ['purchase_order' => $po->fresh(['lines']), 'fallback_po' => $next];
        });
    }

    // --------------------------------------------------------------- delivery

    public function updateDeliveryStatus(PurchaseOrder $po, string $status): PurchaseOrder
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        return DB::transaction(function () use ($po, $status) {
            $po = $this->lock($po);
            // Manual updates only until goods start arriving. After the first
            // receipt, received quantities drive the status (ReceiptService).
            if (GoodsReceipt::query()->where('po_id', $po->id)->exists()) {
                throw new ProcurementException("Status follows received quantities: {$po->po_number} already has a goods receipt, so its delivery status can't be changed by hand.");
            }
            // Delivered means the goods were counted. Accounts checks the bill against what was
            // received, so an order marked delivered with nothing recorded would be billed against 0.
            if ($status === S::DELIVERED) {
                throw new ProcurementException("Record what arrived in Receive goods: {$po->po_number} becomes delivered by itself once everything is received.");
            }
            $old = $po->status;
            $this->transition($po, $status);
            $this->audit->log('DELIVERY_STATUS', 'purchase_order', $po->id, ['status' => $old], ['status' => $status]);

            return $po->fresh(['lines']);
        });
    }

    /**
     * The rest (or all) of a confirmed order isn't coming. Part of it arrived:
     * the order is closed and the request is done. Nothing arrived: the order is
     * cancelled and the next supplier in the top 3 gets a turn.
     *
     * @return array{purchase_order: PurchaseOrder, fallback_po: ?PurchaseOrder}
     */
    public function cancelRest(PurchaseOrder $po, string $comment): array
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        return DB::transaction(function () use ($po, $comment) {
            $po = $this->lock($po);
            $this->assertStatus($po, ReceiptService::RECEIVABLE);
            $old = $po->status;
            $missing = (float) $po->lines->sum(fn ($l) => max(0, (float) $l->quantity - (float) $l->received_quantity));
            if ($missing <= 0) {
                throw new ProcurementException("Everything on {$po->po_number} has arrived, so there is nothing left to cancel.");
            }
            $arrived = GoodsReceipt::query()->where('po_id', $po->id)->exists();
            $to = $arrived ? S::CLOSED : S::CANCELLED;
            $this->transition($po, $to, ['cancellation_reason' => $comment]);
            $this->audit->log($arrived ? 'PO_REST_CANCELLED' : 'PO_NEVER_ARRIVED', 'purchase_order', $po->id, ['status' => $old], [
                'status' => $to, 'po_number' => $po->po_number, 'missing_quantity' => $missing, 'comment' => $comment,
            ]);

            $next = null;
            if ($arrived) {
                // Items that came are done; an item that never came goes to its next supplier.
                foreach ($po->lines as $line) {
                    $requestId = OrderRequests::ofLine($line, $po);
                    if (! $requestId) {
                        continue;
                    }
                    if ((float) $line->received_quantity > 0) {
                        $this->fulfilRequestId($requestId, $po->po_number);
                    } else {
                        $next = $this->fallback($requestId, $po, "{$line->item_description} never arrived on {$po->po_number}") ?? $next;
                    }
                }
            } else {
                PoDispatchAttempt::query()->where('po_id', $po->id)->where('outcome', 'confirmed')->update(['outcome' => 'cancelled']);
                $next = $this->fallbackAll($po, "{$po->po_number} never arrived");
            }

            return ['purchase_order' => $po->fresh(['lines']), 'fallback_po' => $next];
        });
    }

    /** Nothing more is coming for any request on this order. */
    public function fulfilRequest(PurchaseOrder $po): void
    {
        foreach (OrderRequests::ofOrder($po) as $requestId) {
            $this->fulfilRequestId($requestId, $po->po_number);
        }
    }

    /** Nothing more is coming for this request. */
    public function fulfilRequestId(string $requestId, string $poNumber): void
    {
        $request = ProcurementRequest::query()->lockForUpdate()->find($requestId);
        if ($request && $request->status !== 'fulfilled') {
            $old = $request->status;
            $request->update(['status' => 'fulfilled']);
            $this->audit->log('REQUEST_FULFILLED', 'procurement_request', $request->id, ['status' => $old], ['status' => 'fulfilled', 'po_number' => $poNumber]);
        }
    }

    // ---------------------------------------------------------------- helpers

    /**
     * After an automatic decline or timeout: email the next supplier too, if the
     * rules already approved that PO. If that fails it stays a draft for a person;
     * the decline itself is already saved.
     */
    private function emailNextSupplier(?PurchaseOrder $next): void
    {
        if (! $next || ! config('procurement.automation') || $next->status !== S::DRAFT || ! $next->approved_by) {
            return;
        }
        try {
            $today = now(config('procurement.business_hours.timezone'))->toDateString();
            if ($next->expected_delivery && $next->expected_delivery->toDateString() < $today) {
                throw new ProcurementException('The delivery date has already passed. Set a new one, then send it.');
            }
            $this->dispatch($next, $this->mailer->standardEmail($next), viaEmail: true, writtenBy: 'template');
        } catch (Throwable $e) {
            $known = $e instanceof ProcurementException;
            $known || report($e);
            $this->audit->log('PO_EMAIL_FAILED', 'purchase_order', $next->id, null, ['reason' => $known ? $e->getMessage() : 'Unexpected error, see the log.']);
        }
    }

    /** @return array{PurchaseOrder, PoDispatchAttempt} locked, and still waiting for a reply */
    private function lockOpenAttempt(PoDispatchAttempt $attempt): array
    {
        $po = $this->lock($attempt->purchaseOrder);
        $this->assertStatus($po, [S::SENT]);
        $attempt = PoDispatchAttempt::query()->lockForUpdate()->findOrFail($attempt->id);
        if ($attempt->outcome !== 'pending') {
            throw new ProcurementException("{$po->po_number} was already answered.");
        }

        return [$po, $attempt];
    }

    private function confirm(PurchaseOrder $po, PoDispatchAttempt $attempt): void
    {
        $this->transition($po, S::CONFIRMED, ['vendor_confirmation_status' => 'confirmed', 'vendor_confirmed_at' => now()]);
        $attempt->update(['outcome' => 'confirmed']);
    }

    /** Decline or timeout: close this PO and fall back to the next rank. */
    private function closeAsDeclined(PurchaseOrder $po, PoDispatchAttempt $attempt, string $outcome, string $reason): ?PurchaseOrder
    {
        $this->transition($po, S::DECLINED, ['vendor_confirmation_status' => 'rejected', 'cancellation_reason' => $reason]);
        $attempt->update(['outcome' => $outcome]);
        $this->audit->log($outcome === 'timeout' ? 'PO_TIMED_OUT' : 'PO_DECLINED', 'purchase_order', $po->id, ['status' => S::SENT], [
            'status' => S::DECLINED, 'reason' => $reason, 'attempt_id' => $attempt->id,
        ]);

        return $this->fallbackAll($po, $reason);
    }

    /** Every item on the failed order goes to its own next supplier. Returns the first new order. */
    private function fallbackAll(PurchaseOrder $failed, string $reason): ?PurchaseOrder
    {
        $first = null;
        foreach (OrderRequests::ofOrder($failed) as $requestId) {
            $next = $this->fallback($requestId, $failed, $reason); // every item, not only until one is placed
            $first ??= $next;
        }

        return $first;
    }

    /**
     * Next rank in the approved top 3. Auto-approved only if the new total is
     * within the original approver's approval_thresholds limit AND at most
     * fallback_max_increase_pct above the approved amount; otherwise it waits
     * as pending_approval. No ranks left: request goes back for rediscovery.
     */
    private function fallback(string $requestId, PurchaseOrder $failed, string $reason): ?PurchaseOrder
    {
        $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($requestId);
        $tried = OrderRequests::whereCarries(PurchaseOrder::query(), $request->id)->whereNotNull('supplier_id')->pluck('supplier_id')->all();
        $next = ProcurementShortlist::query()
            ->where('request_id', $request->id)->where('status', 'approved')
            ->whereNotIn('supplier_id', $tried)
            ->orderBy('rank')->first();

        if (! $next) {
            ProcurementShortlist::query()->where('request_id', $request->id)->where('status', 'approved')
                ->update(['status' => 'rejected', 'decision_comment' => 'No approved supplier left; rediscovery needed', 'updated_at' => now()]);
            $request->update(['status' => 'pending', 'supplier_id' => null]);
            $this->audit->log('REDISCOVERY_REQUIRED', 'procurement_request', $request->id, ['status' => 'approved'], [
                'status' => 'pending', 'excluded_supplier_ids' => array_values(array_unique(array_map('intval', $tried))), 'last_reason' => $reason,
            ]);

            return null;
        }

        $unitPrice = (float) ($next->scores['unit_price'] ?? 0);
        $total = round($unitPrice * (float) $request->quantity, 2);
        $approvedAmount = (float) $request->total_estimate;
        $approverId = $next->approved_by;
        $limit = $this->rules->limitForRole($this->rules->roleOfUser($approverId) ?? '');
        $maxAllowed = round($approvedAmount * (1 + config('procurement.fallback_max_increase_pct', 10) / 100), 2);
        $auto = $unitPrice > 0 && $limit !== null && $total <= $limit && $total <= $maxAllowed;

        $po = $this->createDraftForRank($request, $next, $auto ? $approverId : null, now(), autoApproved: $auto);
        $request->update(['supplier_id' => $next->supplier_id]);
        $this->audit->log($auto ? 'FALLBACK_AUTO_APPROVED' : 'FALLBACK_NEEDS_APPROVAL', 'procurement_request', $request->id, null, [
            'from_po' => $failed->po_number, 'to_po' => $po->po_number, 'rank' => $next->rank, 'supplier_id' => $next->supplier_id,
            'total' => $total, 'approved_amount' => $approvedAmount, 'max_auto_total' => $maxAllowed, 'approver_limit' => $limit,
        ]);

        return $po;
    }

    private function withinApproval(PurchaseOrder $po, string $approverId): bool
    {
        // What was approved for every item on the order, together.
        $approved = OrderRequests::approvedAmount($po);
        $limit = $this->rules->limitForRole($this->rules->roleOfUser($approverId) ?? '');
        $maxAllowed = $approved * (1 + config('procurement.fallback_max_increase_pct', 10) / 100);

        return $limit !== null && (float) $po->total_amount <= $limit && (float) $po->total_amount <= $maxAllowed + 0.005;
    }

    private function assertNothingToCheck(PurchaseOrder $po): void
    {
        if ($po->vendorResponses()->awaitingCheck()->exists()) {
            throw new ProcurementException("An answer to {$po->po_number} was already typed in. Check that one first.");
        }
    }

    private function openAttempt(PurchaseOrder $po): PoDispatchAttempt
    {
        return PoDispatchAttempt::query()->where('po_id', $po->id)->where('outcome', 'pending')->latest('created_at')->first()
            ?? throw new ProcurementException("{$po->po_number} has no open dispatch attempt.");
    }

    private function rankOf(PurchaseOrder $po): int
    {
        return (int) (ProcurementShortlist::query()->where('request_id', $po->procurement_request_id)
            ->where('supplier_id', $po->supplier_id)->value('rank') ?? 1);
    }

    private function linesTotal(PurchaseOrder $po): float
    {
        return round($po->lines->sum(fn ($l) => (float) $l->quantity * (float) $l->unit_price), 2);
    }

    private function lock(PurchaseOrder $po): PurchaseOrder
    {
        return PurchaseOrder::query()->with(['lines', 'request'])->lockForUpdate()->findOrFail($po->id);
    }

    private function assertStatus(PurchaseOrder $po, array $allowed): void
    {
        if (! in_array($po->status, $allowed, true)) {
            throw new ProcurementException("{$po->po_number} is {$po->status}; this needs it to be ".implode(' or ', $allowed).'.');
        }
    }

    private function transition(PurchaseOrder $po, string $to, array $extra = []): void
    {
        if (! S::canTransition($po->status, $to)) {
            throw new ProcurementException("{$po->po_number} can't go from {$po->status} to {$to}.");
        }
        $po->fill(['status' => $to] + $extra)->save();
    }
}
