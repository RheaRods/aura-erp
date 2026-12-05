<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Damaged goods and short deliveries, handled entirely inside the manager and owner screens.
 *
 * The supplier is only ever emailed. They reply in their own inbox, in their own words, and the MANAGER types
 * that reply in here. Nothing asks a supplier to log in or to fill anything in, and no part of AURA is shown
 * to them.
 *
 * What this writes: delivery_cases, delivery_case_commitments, delivery_case_events, delivery_case_emails and
 * blocked_stock. Everything else it only reads. Stock is still added in one place only, when a bill is paid,
 * and damaged goods never get there at all.
 *
 * The steps:
 *   1. the warehouse records the receipt, so the problem exists before any bill arrives
 *   2. open()            the manager opens a case from the Deliveries screen or the bill's matching screen
 *   3. sendEmail()       the manager approves the wording and AURA sends it
 *   4. recordResponse()  the manager types in what the supplier wrote back
 *   5. commitments       collection and replacement are tracked separately, each with its own date
 *   6. fulfilCommitment  what actually happened is recorded, not what was promised
 *   7. escalate()        anything above the manager goes to the owner
 *   8. settle()          the owner records a credit note or a refund
 *   9. close()           only once the physical and money sides are actually recorded
 */
class DeliveryCaseService
{
    public function __construct(
        private ExceptionFinder $finder,
        private CaseMailer $mailer,
        private BlockedStockService $blocked,
    ) {
    }

    // ------------------------------------------------------------------ reading

    public function all(): array
    {
        $rows = $this->query()->orderByDesc('c.case_id')->get();

        return $rows->map(fn ($r) => $this->shape($r, false))->all();
    }

    /**
     * One case. $full adds the emails, held stock, history and replies, which is several more round trips
     * to the database - worth it for the screen, waste for anything that only needs the figures.
     */
    public function find(int $id, bool $full = true): array
    {
        $row = $this->query()->where('c.case_id', $id)->first();
        if (! $row) {
            throw new OcrException('That case was not found.', 404);
        }

        return $this->shape($row, $full);
    }

    public function forOwner(): array
    {
        return $this->query()->where('c.status', 'with_owner')->orderBy('c.case_id')
            ->get()->map(fn ($r) => $this->shape($r, true))->all();
    }

    /** PO lines with a problem and no open case of that kind yet. */
    public function candidates(): array
    {
        $out = [];
        foreach ($this->finder->openProblems() as $line) {
            foreach ($line['exceptions'] as $kind) {
                if ($kind !== 'damaged' && $kind !== 'short') {
                    continue;   // over-billing is a bill problem, not a delivery case
                }
                if (isset($line['open_cases'][$kind])) {
                    continue;
                }
                $out[] = ['kind' => $kind, 'key' => $kind.':'.$line['po_line_id']] + $line;
            }
        }

        return $out;
    }

    private function query()
    {
        return DB::table('delivery_cases as c')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'c.supplier_id')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'c.po_id')
            ->leftJoin('invoices as i', 'i.invoice_id', '=', 'c.invoice_id')
            ->select('c.*', 's.name as supplier_name', 's.email as supplier_email', 'p.po_number',
                'p.expected_delivery', 'i.invoice_number', 'i.payment_status', 'i.total_amount');
    }

    /** One case as the screens want it. $full also loads commitments, emails, blocked stock and the history. */
    private function shape(object $r, bool $full): array
    {
        $id = (int) $r->case_id;
        $commitments = $this->commitmentsOf($id);
        $due = $this->nextDue($commitments);

        $case = [
            'case_id' => $id,
            'case_number' => $r->case_number,
            'case_type' => $r->case_type,
            'status' => $r->status,
            'stage' => $this->stage($r, $commitments),
            'po_id' => $r->po_id,
            'po_line_id' => $r->po_line_id,
            'po_number' => $r->po_number,
            'grn_number' => $r->goods_receipt_id === null ? null : substr((string) $r->goods_receipt_id, 0, 8),
            'goods_receipt_id' => $r->goods_receipt_id,
            'expected_delivery' => $r->expected_delivery,
            'invoice_id' => $r->invoice_id === null ? null : (int) $r->invoice_id,
            'invoice_number' => $r->invoice_number,
            'invoice_total' => $r->total_amount === null ? null : (float) $r->total_amount,
            'payment_status' => $r->payment_status,
            'supplier_id' => (int) $r->supplier_id,
            'supplier' => $r->supplier_name,
            'supplier_email' => $r->supplier_email,
            'product_id' => $r->product_id === null ? null : (int) $r->product_id,
            'item_name' => $r->item_name,
            'quantity_ordered' => (float) $r->quantity_ordered,
            'quantity_received' => (float) $r->quantity_received,
            'quantity_accepted' => (float) $r->quantity_accepted,
            'quantity_damaged' => (float) $r->quantity_damaged,
            'quantity_outstanding' => (float) $r->quantity_outstanding,
            'quantity_invoiced' => (float) $r->quantity_invoiced,
            'unit_price' => $r->unit_price === null ? null : (float) $r->unit_price,
            'open_value' => $r->unit_price === null ? null
                : round(($r->case_type === 'damaged' ? (float) $r->quantity_damaged : (float) $r->quantity_outstanding) * (float) $r->unit_price, 2),
            'inspection_note' => $r->inspection_note,
            'supplier_response' => $r->supplier_response,
            'supplier_remarks' => $r->supplier_remarks,
            'response_recorded_by' => $r->response_recorded_by,
            'response_recorded_at' => $r->response_recorded_at,
            'owner_decision' => $r->owner_decision,
            'owner_reason' => $r->owner_reason,
            'owner_decided_by' => $r->owner_decided_by,
            'owner_decided_at' => $r->owner_decided_at,
            'settlement_type' => $r->settlement_type,
            'settlement_reference' => $r->settlement_reference,
            'settlement_amount' => $r->settlement_amount === null ? null : (float) $r->settlement_amount,
            'closed_reason' => $r->closed_reason,
            'closed_at' => $r->closed_at,
            'created_by' => $r->created_by,
            'created_at' => $r->created_at,
            'commitments' => $commitments,
            'next_due_date' => $due['date'] ?? null,
            'overdue_days' => $due['overdue_days'] ?? null,
            'mail_enabled' => $this->mailer->enabled(),
        ];

        if ($full) {
            $case['emails'] = $this->mailer->forCase($id);
            $case['blocked_stock'] = $this->blocked->forCase($id);
            $case['events'] = $this->eventsOf($id);
            $case['replies'] = $this->repliesOf($id);
            $case['close_blockers'] = $this->closeBlockers($case);
        }

        return $case;
    }

    /**
     * Supplier replies read out of the mailbox, newest first.
     *
     * Each carries the supplier's own words and what the parser made of them. Nothing here has changed the
     * case: a reply is a suggestion until a manager records it, which is why the suggestion travels beside
     * the text rather than instead of it.
     */
    private function repliesOf(int $id): array
    {
        // Reading replies is an extra, not the case itself. If the table is not there yet, or the query
        // fails for any other reason, the case must still open: losing the whole screen because one newer
        // feature is half-installed would be far worse than showing it without the replies.
        try {
            return $this->readReplies($id);
        } catch (\Throwable $e) {
            Log::warning('[ocr] could not read supplier replies for case '.$id.': '.$e->getMessage());

            return [];
        }
    }

    private function readReplies(int $id): array
    {
        return DB::table('delivery_case_replies')->where('case_id', $id)
            ->orderByDesc('reply_id')->get()
            ->map(fn ($r) => [
                'reply_id' => (int) $r->reply_id,
                'from_address' => $r->from_address,
                'subject' => $r->subject,
                'body' => $r->body,
                'received_at' => $r->received_at,
                'status' => $r->status,
                'handled_by' => $r->handled_by,
                'handled_at' => $r->handled_at,
                'suggestion' => json_decode((string) $r->suggestion, true) ?: [],
            ])->all();
    }

    /** Marks a reply as dealt with, so it stops asking for attention. */
    public function markReply(int $caseId, int $replyId, string $status, ?string $by): array
    {
        $row = DB::table('delivery_case_replies')->where('reply_id', $replyId)->where('case_id', $caseId)->first();
        if (! $row) {
            throw new OcrException('That reply was not found on this case.', 404);
        }
        DB::table('delivery_case_replies')->where('reply_id', $replyId)->update([
            'status' => $status,
            'handled_by' => $by,
            'handled_at' => now()->toDateTimeString(),
        ]);

        return $this->find($caseId);
    }

    /** A short phrase for the screen, worked out from the case and its commitments. */
    private function stage(object $r, array $commitments): string
    {
        if ($r->status === 'closed') {
            return 'Closed';
        }
        if ($r->status === 'with_owner') {
            return 'With the owner';
        }
        if ($r->status === 'open') {
            return 'Not sent to the supplier yet';
        }
        if ($r->status === 'awaiting_supplier') {
            return 'Waiting for the supplier to reply';
        }
        $live = array_filter($commitments, fn ($c) => in_array($c['status'], ['pending', 'accepted', 'partially_fulfilled'], true));
        if (! $live) {
            return 'Reply recorded';
        }
        $words = ['replacement' => 'replacement', 'collection' => 'collection', 'remaining_delivery' => 'the rest of the delivery'];
        $parts = [];
        foreach ($live as $c) {
            $parts[] = ($c['overdue_days'] > 0 ? 'overdue ' : 'awaiting ').$words[$c['kind']];
        }

        return ucfirst(implode(' and ', array_unique($parts)));
    }

    private function commitmentsOf(int $caseId): array
    {
        $today = date('Y-m-d');

        return DB::table('delivery_case_commitments')->where('case_id', $caseId)->orderBy('commitment_id')
            ->get()->map(function ($c) use ($today) {
                $live = in_array($c->status, ['pending', 'accepted', 'partially_fulfilled'], true);
                $overdue = $live && $c->promised_date !== null && substr((string) $c->promised_date, 0, 10) < $today
                    ? (int) ((strtotime($today) - strtotime((string) $c->promised_date)) / 86400) : 0;
                $dueIn = $live && $c->promised_date !== null
                    ? (int) ((strtotime((string) $c->promised_date) - strtotime($today)) / 86400) : null;

                return [
                    'commitment_id' => (int) $c->commitment_id,
                    'kind' => $c->kind,
                    'quantity_promised' => (float) $c->quantity_promised,
                    'quantity_fulfilled' => (float) $c->quantity_fulfilled,
                    'quantity_rejected' => (float) $c->quantity_rejected,
                    'quantity_left' => max(0, (float) $c->quantity_promised - (float) $c->quantity_fulfilled),
                    'promised_date' => $c->promised_date,
                    'status' => $c->status,
                    'overdue_days' => $overdue,
                    'due_in_days' => $dueIn,
                    'fulfilled_at' => $c->fulfilled_at,
                    'cancel_reason' => $c->cancel_reason,
                    'supplier_remarks' => $c->supplier_remarks,
                    'recorded_by' => $c->recorded_by,
                ];
            })->all();
    }

    private function nextDue(array $commitments): array
    {
        $best = [];
        foreach ($commitments as $c) {
            if (! in_array($c['status'], ['pending', 'accepted', 'partially_fulfilled'], true) || ! $c['promised_date']) {
                continue;
            }
            if (! $best || $c['promised_date'] < $best['date']) {
                $best = ['date' => $c['promised_date'], 'overdue_days' => $c['overdue_days'], 'kind' => $c['kind']];
            }
        }

        return $best;
    }

    private function eventsOf(int $caseId): array
    {
        return DB::table('delivery_case_events')->where('case_id', $caseId)->orderBy('event_id')
            ->get(['event_id', 'action', 'detail', 'actor', 'created_at'])
            ->map(fn ($e) => ['event_id' => (int) $e->event_id, 'action' => $e->action,
                'detail' => $e->detail, 'actor' => $e->actor, 'at' => $e->created_at])->all();
    }

    // ------------------------------------------------------------------ opening

    /**
     * Opens a case for one PO line. The numbers are read from the database again here, so a changed screen
     * cannot invent them. For a damaged case the rejected units are put into blocked_stock at the same time.
     */
    public function open(array $data): array
    {
        $kind = $data['kind'];
        $lineId = $data['po_line_id'];

        $line = null;
        foreach ($this->finder->openProblems() as $l) {
            if ($l['po_line_id'] === $lineId && in_array($kind, $l['exceptions'], true)) {
                $line = $l;
                break;
            }
        }
        if (! $line) {
            throw new OcrException('There is no open '.($kind === 'damaged' ? 'damaged-goods' : 'short-delivery')
                .' problem on that item any more. The goods may have arrived, or it may already be resolved.');
        }
        if (isset($line['open_cases'][$kind])) {
            throw new OcrException('A case is already open for this: '.$line['open_cases'][$kind]['case_number'].'.');
        }
        if ($line['supplier_id'] === null) {
            throw new OcrException('That purchase order has no supplier, so the supplier cannot be contacted.');
        }

        $receipt = null;
        $note = null;
        foreach ($line['receipts'] as $r) {
            if (($r['damaged'] ?? 0) > 0) {
                $receipt = $r['id'];
                $note = $r['notes'] ?: ($r['wrong_brand'] ? 'Wrong brand delivered.' : null);
                break;
            }
        }

        $id = DB::transaction(function () use ($line, $kind, $receipt, $note, $data) {
            $id = (int) DB::table('delivery_cases')->insertGetId([
                'case_number' => $this->nextNumber($line['po_number']),
                'case_type' => $kind,
                'status' => 'open',
                'po_id' => $line['po_id'],
                'po_line_id' => $line['po_line_id'],
                'goods_receipt_id' => $kind === 'damaged' ? $receipt : null,
                'invoice_id' => $data['invoice_id'] ?? $this->billFor($line['po_line_id']),
                'supplier_id' => $line['supplier_id'],
                'product_id' => $line['product_id'],
                'item_name' => $line['item_name'],
                'quantity_ordered' => $line['quantity_ordered'],
                'quantity_received' => $line['quantity_received'],
                'quantity_accepted' => $line['quantity_accepted'],
                'quantity_damaged' => $line['quantity_damaged'],
                'quantity_outstanding' => $line['quantity_outstanding'],
                'quantity_invoiced' => $line['quantity_invoiced'],
                'unit_price' => $line['unit_price'],
                'inspection_note' => $note,
                'created_by' => $data['created_by'] ?? null,
                'created_at' => now()->toDateTimeString(),
                'updated_at' => now()->toDateTimeString(),
            ], 'case_id');

            // rejected goods are held apart from this moment. They are never stock and can never be sold.
            if ($kind === 'damaged') {
                $this->blocked->blockForLine($line, $id);
            }

            $this->event($id, 'case_opened', $data['created_by'] ?? null,
                $kind === 'damaged'
                    ? self::n($line['quantity_damaged']).' rejected at inspection and put into blocked stock'
                    : self::n($line['quantity_outstanding']).' outstanding of '.self::n($line['quantity_ordered']).' ordered');

            return $id;
        });

        return $this->find($id);
    }

    private function nextNumber(?string $poNumber): string
    {
        $base = 'DC-'.($poNumber ? preg_replace('/^PO-/', '', $poNumber) : date('Ymd'));
        $n = DB::table('delivery_cases')->where('case_number', 'like', $base.'-%')->count() + 1;
        while (DB::table('delivery_cases')->where('case_number', $base.'-'.$n)->exists()) {
            $n++;
        }

        return $base.'-'.$n;
    }

    private function billFor(string $poLineId): ?int
    {
        $id = DB::table('invoice_line_items as li')
            ->join('invoices as i', 'i.invoice_id', '=', 'li.invoice_id')
            ->where('li.po_line_id', $poLineId)
            ->whereNotIn('i.payment_status', ['rejected'])
            ->orderByDesc('i.invoice_id')->value('i.invoice_id');

        return $id === null ? null : (int) $id;
    }

    // ------------------------------------------------------------------ the email

    /** The wording AURA suggests, for the manager to read and change before anything is sent. */
    public function draftEmail(int $id, string $purpose = 'enquiry'): array
    {
        // The wording needs the figures and nothing else, so this skips loading the emails, the history,
        // the held stock and the replies. Those are four more trips to the database, and the manager was
        // waiting through all of them just to see a draft appear.
        return $this->mailer->draft($this->find($id, false), $purpose);
    }

    /** Sends the wording the manager approved. It throws if the mail server did not take it. */
    public function sendEmail(int $id, string $subject, string $body, string $purpose, ?string $by): array
    {
        // The summary is all the email needs: the supplier, the figures and the references. Loading the
        // emails, history, held stock and replies here as well doubled the trips to the database on the
        // one action the manager already waits on while Gmail is handed the message.
        $case = $this->find($id, false);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is closed.');
        }

        // Written down and checked now: a missing address or a switched-off mailbox still fails here, in
        // front of the manager, where they can do something about it.
        $row = $this->mailer->prepare($case, $subject, $body, $purpose, $by);

        /*
         * Gmail is contacted after the browser already has its answer.
         *
         * afterResponse runs this once the reply has been flushed, so pressing send returns immediately
         * instead of holding the screen for the second or two the mail server takes. It needs no queue and
         * no extra process. The row stays 'draft' until the message is genuinely accepted and only then
         * becomes 'sent', so nothing is ever reported as delivered when it was not - and if it is refused,
         * the row records 'failed' with the reason and the manager sees it in the history.
         */
        $send = function () use ($id, $case, $row, $by, $subject, $purpose) {
            try {
                $sent = $this->mailer->deliver($row, $case);
                DB::table('delivery_cases')->where('case_id', $id)->update([
                    'status' => $case['status'] === 'open' ? 'awaiting_supplier' : $case['status'],
                    'updated_at' => now()->toDateTimeString(),
                ]);
                $this->event($id, 'email_sent', $by, $purpose.' to '.$sent['to'].': '.$subject);
            } catch (\Throwable $e) {
                // deliver() has already marked the row failed with the reason; nothing else to undo
                Log::warning('[ocr] deferred send failed for case '.$id.': '.$e->getMessage());
            }
        };

        // On Vercel nothing runs after the reply: the function is frozen as soon as the browser has its
        // answer, so a send pushed past the response never happens and the email stays 'sending' forever.
        // There the email is sent before answering; the manager waits a second or two, and it really goes.
        if (config('ocr.mail_send_now')) {
            $send();

            return $this->find($id);
        }

        $job = dispatch($send);

        // With no queue set up (QUEUE_CONNECTION=sync, the default) Laravel would run this immediately and
        // the manager would be waiting on the mail server after all, so it is pushed past the response
        // instead. Give the project a real queue and a worker, and this goes to that worker: off this
        // process entirely, so not even the next click can be held up by it.
        if (config('queue.default') === 'sync') {
            $job->afterResponse();
        }

        return $this->find($id);
    }

    // ------------------------------------------------------------------ the supplier's reply, typed in by the manager

    /**
     * What the supplier wrote back, as the manager read it in their own inbox.
     * $data: response (replace|collect|both|unable|refused|other), remarks, commitments[] of
     *        {kind, quantity, promised_date}, recorded_by.
     */
    public function recordResponse(int $id, array $data, ?string $by): array
    {
        $case = $this->find($id);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is closed.');
        }

        DB::transaction(function () use ($id, $case, $data, $by) {
            DB::table('delivery_cases')->where('case_id', $id)->update([
                'supplier_response' => $data['response'],
                'supplier_remarks' => $data['remarks'] ?? null,
                'response_recorded_by' => $by,
                'response_recorded_at' => now()->toDateTimeString(),
                // a supplier who cannot deliver needs a decision above the manager
                'status' => in_array($data['response'], ['unable', 'refused'], true) ? 'with_owner' : 'in_progress',
                'updated_at' => now()->toDateTimeString(),
            ]);

            foreach ($data['commitments'] ?? [] as $c) {
                $this->insertCommitment($id, $case, $c, $by);
            }

            $this->event($id, 'response_recorded', $by,
                'Supplier said: '.$this->responseWords($data['response'])
                .(($data['remarks'] ?? '') !== '' ? ' - '.$data['remarks'] : ''));
        });

        return $this->find($id);
    }

    /** Adds one more promise later, for example a revised date after a missed one. */
    public function addCommitment(int $id, array $c, ?string $by): array
    {
        $case = $this->find($id);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is closed.');
        }
        $this->insertCommitment($id, $case, $c, $by);
        if ($case['status'] === 'awaiting_supplier' || $case['status'] === 'open') {
            DB::table('delivery_cases')->where('case_id', $id)->update(['status' => 'in_progress', 'updated_at' => now()->toDateTimeString()]);
        }

        return $this->find($id);
    }

    private function insertCommitment(int $id, array $case, array $c, ?string $by): void
    {
        $qty = (float) $c['quantity'];
        $max = $case['case_type'] === 'damaged' ? max($case['quantity_damaged'], 0) : max($case['quantity_outstanding'], 0);
        if ($qty <= 0) {
            throw new OcrException('The promised quantity must be more than zero.');
        }
        if ($max > 0 && $qty > $max + 0.0005) {
            throw new OcrException('The supplier cannot promise more than the '.self::n($max).' that is open on this case.');
        }
        if (! empty($c['promised_date']) && $c['promised_date'] < date('Y-m-d')) {
            throw new OcrException('The promised date cannot be in the past.');
        }

        DB::table('delivery_case_commitments')->insert([
            'case_id' => $id,
            'kind' => $c['kind'],
            'quantity_promised' => $qty,
            'promised_date' => $c['promised_date'] ?? null,
            'status' => 'pending',
            'supplier_remarks' => $c['remarks'] ?? null,
            'recorded_by' => $by,
            'created_at' => now()->toDateTimeString(),
            'updated_at' => now()->toDateTimeString(),
        ]);
        $this->event($id, 'commitment_recorded', $by,
            ucfirst(str_replace('_', ' ', $c['kind'])).': '.self::n($qty)
            .(empty($c['promised_date']) ? ' (no date given)' : ' by '.$c['promised_date']));
    }

    /** The manager is happy with the date. */
    public function acceptCommitment(int $commitmentId, ?string $by): array
    {
        $c = $this->commitment($commitmentId);
        if ($c->status !== 'pending') {
            throw new OcrException('Only a promise that is still pending can be accepted.');
        }
        DB::table('delivery_case_commitments')->where('commitment_id', $commitmentId)
            ->update(['status' => 'accepted', 'updated_at' => now()->toDateTimeString()]);
        $this->event((int) $c->case_id, 'date_accepted', $by,
            ucfirst(str_replace('_', ' ', $c->kind)).' by '.($c->promised_date ?: 'no date'));

        return $this->find((int) $c->case_id);
    }

    /**
     * The date is too late, or the arrangement is being called off. The reason is required and kept.
     * Cancelling an arrangement does NOT cancel the purchase order and does NOT resolve the rejected stock.
     */
    public function cancelCommitment(int $commitmentId, string $reason, ?string $by): array
    {
        $c = $this->commitment($commitmentId);
        if (in_array($c->status, ['cancelled', 'fulfilled'], true)) {
            throw new OcrException('That promise is already finished.');
        }
        DB::table('delivery_case_commitments')->where('commitment_id', $commitmentId)
            ->update(['status' => 'cancelled', 'cancel_reason' => $reason, 'updated_at' => now()->toDateTimeString()]);
        $this->event((int) $c->case_id, 'commitment_cancelled', $by,
            ucfirst(str_replace('_', ' ', $c->kind)).' cancelled: '.$reason);

        return $this->find((int) $c->case_id);
    }

    /**
     * What ACTUALLY happened, not what was promised. For a replacement or a late delivery the manager records
     * the new goods receipt first; here they record how much of the promise it covered, and how much of it was
     * damaged again. A promise is never finished just because a date passed.
     */
    public function fulfilCommitment(int $commitmentId, array $data, ?string $by): array
    {
        $c = $this->commitment($commitmentId);
        if (in_array($c->status, ['cancelled', 'fulfilled'], true)) {
            throw new OcrException('That promise is already finished.');
        }
        $accepted = (float) $data['quantity'];
        $rejected = (float) ($data['quantity_rejected'] ?? 0);
        $left = (float) $c->quantity_promised - (float) $c->quantity_fulfilled;
        if ($accepted < 0 || $rejected < 0 || ($accepted + $rejected) > $left + 0.0005) {
            throw new OcrException('Enter a number between 0 and '.self::n($left).'.');
        }

        $done = (float) $c->quantity_fulfilled + $accepted;
        $complete = $done >= (float) $c->quantity_promised - 0.0005;

        DB::table('delivery_case_commitments')->where('commitment_id', $commitmentId)->update([
            'quantity_fulfilled' => $done,
            'quantity_rejected' => (float) $c->quantity_rejected + $rejected,
            'status' => $complete ? 'fulfilled' : 'partially_fulfilled',
            'fulfilled_at' => $data['happened_on'] ?? date('Y-m-d'),
            'goods_receipt_id' => $data['goods_receipt_id'] ?? null,
            'updated_at' => now()->toDateTimeString(),
        ]);

        $what = $c->kind === 'collection' ? 'collected' : 'received and accepted';
        $this->event((int) $c->case_id, 'commitment_fulfilled', $by,
            self::n($accepted).' '.$what.($rejected > 0 ? ', '.self::n($rejected).' rejected again' : '')
            .($complete ? ' (complete)' : ' (part of '.self::n((float) $c->quantity_promised).')'));

        // goods the supplier collected stop being held
        if ($c->kind === 'collection' && $accepted > 0) {
            $this->clearBlockedForCase((int) $c->case_id, $accepted, 'returned', $by);
        }
        // replacement goods that were damaged again stay an open problem, so say so plainly
        if ($rejected > 0) {
            $this->event((int) $c->case_id, 'replacement_damaged', $by,
                self::n($rejected).' of the replacement failed inspection and is still unresolved.');
        }

        return $this->find((int) $c->case_id);
    }

    private function commitment(int $id): object
    {
        $c = DB::table('delivery_case_commitments')->where('commitment_id', $id)->first();
        if (! $c) {
            throw new OcrException('That promise was not found.', 404);
        }

        return $c;
    }

    // ------------------------------------------------------------------ blocked stock

    /** Records what happened to the goods being held: collected, returned or written off. */
    public function clearBlocked(int $blockedId, float $qty, string $status, ?string $notes, ?string $by): array
    {
        $row = DB::table('blocked_stock')->where('blocked_id', $blockedId)->first();
        if (! $row) {
            throw new OcrException('That blocked-stock record was not found.', 404);
        }
        $this->blocked->clear($blockedId, $qty, $status, $notes, $by);
        if ($row->case_id !== null) {
            $this->event((int) $row->case_id, 'blocked_stock_cleared', $by,
                self::n($qty).' '.$row->item_name.' marked '.str_replace('_', ' ', $status));

            return $this->find((int) $row->case_id);
        }

        return [];
    }

    /** Used when a collection is recorded: takes the collected units off what is being held. */
    private function clearBlockedForCase(int $caseId, float $qty, string $status, ?string $by): void
    {
        foreach ($this->blocked->forCase($caseId) as $b) {
            if ($qty <= 0.0005) {
                break;
            }
            $take = min($qty, $b['quantity_left']);
            if ($take <= 0) {
                continue;
            }
            $this->blocked->clear($b['blocked_id'], $take, $status, null, $by);
            $qty -= $take;
        }
    }

    // ------------------------------------------------------------------ the owner

    /** Anything above the manager's authority goes to the owner with a note. */
    public function escalate(int $id, ?string $note, ?string $by): array
    {
        $case = $this->find($id);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is closed.');
        }
        DB::table('delivery_cases')->where('case_id', $id)
            ->update(['status' => 'with_owner', 'updated_at' => now()->toDateTimeString()]);
        $this->event($id, 'escalated', $by, $note ?: 'Sent to the owner to decide.');

        return $this->find($id);
    }

    /**
     * The owner's decision. A reason is kept for every one of them.
     * Closing the undelivered balance never cancels the whole purchase order; only the balance is settled.
     */
    public function ownerDecide(int $id, string $decision, ?string $reason, ?string $by): array
    {
        $case = $this->find($id);
        if ($case['status'] !== 'with_owner') {
            throw new OcrException('Only a case that is with the owner can be decided.');
        }
        if (trim((string) $reason) === '') {
            throw new OcrException('Please write the reason. It is kept with the case.');
        }

        DB::table('delivery_cases')->where('case_id', $id)->update([
            'owner_decision' => $decision,
            'owner_reason' => $reason,
            'owner_decided_by' => $by,
            'owner_decided_at' => now()->toDateTimeString(),
            'status' => 'in_progress',   // back to the manager, with the decision recorded on the case
            'updated_at' => now()->toDateTimeString(),
        ]);
        $this->event($id, 'owner_decision', $by, $this->decisionWords($decision).': '.$reason);

        return $this->find($id);
    }

    /**
     * The owner records the credit note or the refund. The supplier's bill is never changed by AURA: a
     * corrected bill is scanned again like any other. A bill that was already paid is settled here too,
     * rather than being deleted or rejected.
     */
    public function settle(int $id, string $type, ?string $reference, ?float $amount, ?string $by): array
    {
        $case = $this->find($id);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is closed.');
        }
        if ($type !== 'none' && trim((string) $reference) === '') {
            throw new OcrException('Enter the credit note number or the refund reference.');
        }
        $value = $amount !== null ? $amount : $case['open_value'];
        if ($type !== 'none' && $value === null) {
            throw new OcrException('This PO line has no price, so enter the amount yourself.');
        }

        DB::table('delivery_cases')->where('case_id', $id)->update([
            'settlement_type' => $type,
            'settlement_reference' => $type === 'none' ? null : $reference,
            'settlement_amount' => $type === 'none' ? null : $value,
            'settlement_by' => $by,
            'settlement_at' => now()->toDateTimeString(),
            'status' => 'in_progress',
            'updated_at' => now()->toDateTimeString(),
        ]);
        $words = ['credit_note' => 'Credit note', 'refund' => 'Refund', 'none' => 'No money adjustment'][$type];
        $this->event($id, 'settlement_recorded', $by,
            $words.($type === 'none' ? '' : ' '.$reference.' for '.self::n((float) $value))
            .($case['payment_status'] === 'paid' ? ' (the bill was already paid, so this is a correction)' : ''));

        return $this->find($id);
    }

    // ------------------------------------------------------------------ closing

    /** Why a case cannot be closed yet. An empty list means it can. */
    private function closeBlockers(array $case): array
    {
        if ($case['status'] === 'closed') {
            return [];
        }
        $out = [];

        foreach ($case['commitments'] as $c) {
            if (in_array($c['status'], ['pending', 'accepted', 'partially_fulfilled'], true)) {
                $out[] = ucfirst(str_replace('_', ' ', $c['kind'])).' of '.self::n($c['quantity_left'])
                    .' is still open. Record what happened, or cancel it with a reason.';
            }
        }

        if ($case['case_type'] === 'damaged') {
            $held = 0.0;
            foreach ($case['blocked_stock'] ?? [] as $b) {
                $held += $b['quantity_left'];
            }
            if ($held > 0.0005) {
                $out[] = self::n($held).' is still being held as blocked stock. Record whether it was collected, '
                    .'sent back or written off.';
            }
            if ($case['settlement_type'] === null && ! $this->hasAcceptedReplacement($case)) {
                $out[] = 'Nothing has settled the money yet. Either a replacement has to be received and accepted, '
                    .'or the owner records a credit note, a refund, or that no adjustment is due.';
            }
        } else {
            $outstanding = $case['quantity_outstanding'];
            foreach ($case['commitments'] as $c) {
                if ($c['kind'] === 'remaining_delivery') {
                    $outstanding -= $c['quantity_fulfilled'];
                }
            }
            if ($outstanding > 0.0005 && $case['owner_decision'] === null && $case['settlement_type'] === null) {
                $out[] = self::n($outstanding).' is still outstanding. Either it arrives, or the owner decides '
                    .'what happens to the balance.';
            }
        }

        return $out;
    }

    private function hasAcceptedReplacement(array $case): bool
    {
        foreach ($case['commitments'] as $c) {
            if ($c['kind'] === 'replacement' && $c['quantity_fulfilled'] > 0) {
                return true;
            }
        }

        return false;
    }

    /** Closes the case. It refuses while anything above is still unrecorded. */
    public function close(int $id, string $reason, ?string $by): array
    {
        $case = $this->find($id);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is already closed.');
        }
        if ($case['close_blockers']) {
            throw new OcrException('This case cannot be closed yet. '.implode(' ', $case['close_blockers']));
        }
        if (trim($reason) === '') {
            throw new OcrException('Write one line about how it was resolved.');
        }

        DB::table('delivery_cases')->where('case_id', $id)->update([
            'status' => 'closed', 'closed_reason' => $reason, 'closed_by' => $by,
            'closed_at' => now()->toDateTimeString(), 'updated_at' => now()->toDateTimeString(),
        ]);
        $this->event($id, 'case_closed', $by, $reason);

        return $this->find($id);
    }

    /** Corrects a quantity that was typed in wrongly. The old value is kept in the history. */
    public function correctQuantity(int $id, string $field, float $value, string $reason, ?string $by): array
    {
        $allowed = ['quantity_received', 'quantity_accepted', 'quantity_damaged', 'quantity_outstanding', 'quantity_invoiced'];
        if (! in_array($field, $allowed, true)) {
            throw new OcrException('That field cannot be corrected here.');
        }
        $case = $this->find($id);
        if ($case['status'] === 'closed') {
            throw new OcrException('This case is closed.');
        }
        $old = $case[$field];
        DB::table('delivery_cases')->where('case_id', $id)
            ->update([$field => $value, 'updated_at' => now()->toDateTimeString()]);
        $this->event($id, 'quantity_corrected', $by,
            str_replace('quantity_', '', $field).': '.self::n($old).' changed to '.self::n($value).'. '.$reason,
            [$field => $old], [$field => $value]);

        return $this->find($id);
    }

    // ------------------------------------------------------------------ small helpers

    private function event(int $caseId, string $action, ?string $actor, ?string $detail, ?array $old = null, ?array $new = null): void
    {
        DB::table('delivery_case_events')->insert([
            'case_id' => $caseId, 'action' => $action, 'detail' => $detail, 'actor' => $actor,
            'old_values' => $old === null ? null : json_encode($old),
            'new_values' => $new === null ? null : json_encode($new),
            'created_at' => now()->toDateTimeString(),
        ]);
    }

    private function responseWords(string $r): string
    {
        return [
            'replace' => 'will send replacement goods',
            'collect' => 'will collect the rejected goods',
            'both' => 'will collect the rejected goods and send replacements',
            'unable' => 'cannot deliver the outstanding quantity',
            'refused' => 'refuses to replace or refund',
            'other' => 'something else (see remarks)',
        ][$r] ?? $r;
    }

    private function decisionWords(string $d): string
    {
        return [
            'close_balance' => 'Close the undelivered balance',
            'source_elsewhere' => 'Buy the balance from another supplier',
            'keep_waiting' => 'Keep waiting',
            'pay_received' => 'Pay only for what was received',
            'reject' => 'Reject',
            'other' => 'Other decision',
        ][$d] ?? $d;
    }

    private static function n(mixed $v): string
    {
        return rtrim(rtrim(number_format((float) $v, 2, '.', ''), '0'), '.');
    }
}