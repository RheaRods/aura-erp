<?php

namespace App\Modules\Procurement\Services\Agents;

use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Services\AuditLogger;
use App\Modules\Procurement\Support\AgentsUnavailable;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use App\Modules\Procurement\Support\PurchaseOrderStatus as S;

/**
 * Email agent: drafts the PO email and reads a pasted supplier reply. Both only
 * fill in a form; a person checks, edits and submits it. Kept in audit_log.
 */
class AiEmailService
{
    public function __construct(
        private readonly AgentsClient $agents,
        private readonly ApprovalRules $rules,
        private readonly AuditLogger $audit,
    ) {}

    public function draft(PurchaseOrder $po): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');
        if (! in_array($po->status, [S::DRAFT, S::APPROVED], true) || ! $po->approved_by) {
            throw new ProcurementException("{$po->po_number} isn't ready to send, so there is no email to draft yet.");
        }
        $facts = AgentPayloads::po($po);
        if (! $facts['expected_delivery'] || $facts['supplier_name'] === '' || $facts['total_amount'] <= 0) {
            throw new ProcurementException('Set the supplier, prices and expected delivery date before drafting the email.');
        }

        $input = [
            'po' => $facts,
            'priority' => $po->request?->priority ?? 'medium',
            'store_name' => config('procurement.email.store_name'),
            'store_address' => config('procurement.email.store_address'),
        ];
        $answer = $this->ask($po, 'email_draft', fn () => $this->agents->draftPoEmail($input));
        $this->audit->log('AI_EMAIL_DRAFTED', 'purchase_order', $po->id, null, ['decided_by' => 'ai'] + $answer['meta'] + [
            'input' => $input, 'input_hash' => AgentPayloads::hash($facts), 'output' => $answer['result'],
        ]);

        return $answer['result'] + ['model' => $answer['meta']['model'], 'fake' => $answer['meta']['fake'], 'generated_at' => $answer['meta']['generated_at']];
    }

    /** The last draft, if the order hasn't changed since it was written. */
    public function latestDraft(PurchaseOrder $po): ?array
    {
        $row = AuditLog::query()->where('entity_id', $po->id)->where('action', 'AI_EMAIL_DRAFTED')->orderByDesc('created_at')->orderByDesc('id')->first()?->new_values;
        if (! $row || $row['input_hash'] !== AgentPayloads::hash(AgentPayloads::po($po))) {
            return null;
        }

        return $row['output'] + ['model' => $row['model'], 'fake' => $row['fake'], 'generated_at' => $row['generated_at']];
    }

    public function classify(PurchaseOrder $po, string $text): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');
        if ($po->status !== S::SENT) {
            throw new ProcurementException("{$po->po_number} is {$po->status}; replies are read while it is sent.");
        }

        $input = ['reply_text' => trim($text), 'po' => AgentPayloads::po($po), 'today' => now(config('procurement.business_hours.timezone'))->toDateString()];
        $answer = $this->ask($po, 'classify_reply', fn () => $this->agents->classifyReply($input));
        $log = $this->audit->log('AI_REPLY_CLASSIFIED', 'purchase_order', $po->id, null, ['decided_by' => 'ai'] + $answer['meta'] + [
            'input' => $input, 'output' => $answer['result'],
        ]);

        return ['classification_id' => $log->id, 'model' => $answer['meta']['model'], 'fake' => $answer['meta']['fake']] + $answer['result'];
    }

    /** An earlier classification of a reply to this PO (what the reply form was filled from). */
    public function classification(PurchaseOrder $po, string $id): array
    {
        return AuditLog::query()->where('id', $id)->where('entity_id', $po->id)->where('action', 'AI_REPLY_CLASSIFIED')->first()?->new_values['output']
            ?? throw new ProcurementException("That AI reading doesn't belong to {$po->po_number}.");
    }

    private function ask(PurchaseOrder $po, string $step, callable $call): array
    {
        set_time_limit((int) config('procurement.agents.call_timeout_seconds', 30) + 30);
        try {
            return $call();
        } catch (AgentsUnavailable $e) {
            $this->audit->log('AI_UNAVAILABLE', 'purchase_order', $po->id, null, ['step' => $step, 'reason' => $e->reason]);
            throw $e;
        }
    }
}
