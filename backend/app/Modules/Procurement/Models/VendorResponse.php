<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Collection;

/**
 * vendor_responses (P1). Every supplier reply to a PO.
 * CHECKs: channel IN (button, email, manual);
 *         intent IN (confirm, decline, counter, partial, question).
 * A counter / partial reply with handled_at NULL is waiting for a manager.
 * A confirm / decline typed in by staff with handled_at NULL is only a report:
 * it counts once the supplier presses the same button, or a manager checked it.
 * A counter can be about the price, the delivery date, or both. There is no
 * column for the date: it is in the VENDOR_REPLIED audit entry of the reply.
 */
class VendorResponse extends Model
{
    use HasUuids;

    public const CHANNELS = ['button', 'email', 'manual'];
    public const INTENTS = ['confirm', 'decline', 'counter', 'partial', 'question'];
    public const NEEDS_DECISION = ['counter', 'partial'];
    public const NEEDS_CHECK = ['confirm', 'decline'];

    protected $table = 'vendor_responses';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'po_id', 'supplier_id', 'channel', 'raw_text', 'intent', 'counter_price', 'counter_qty',
        'confidence', 'handled_by', 'handled_at', 'received_at',
    ];

    protected $casts = [
        'supplier_id' => 'integer',
        'counter_price' => 'decimal:2',
        'counter_qty' => 'float',
        'confidence' => 'float',
        'handled_at' => 'datetime',
        'received_at' => 'datetime',
    ];

    /** Proposed delivery dates by response id (only replies that have one). */
    public static function proposedDates(iterable $poIds): array
    {
        return AuditLog::query()->whereIn('entity_id', $poIds)->where('action', 'VENDOR_REPLIED')->get(['new_values'])
            ->filter(fn ($a) => ! empty($a->new_values['new_delivery_date']))
            ->mapWithKeys(fn ($a) => [$a->new_values['response_id'] => $a->new_values['new_delivery_date']])
            ->all();
    }

    /** Adds new_delivery_date to each response, for API answers (never saved). */
    public static function attachProposedDates(Collection $responses): void
    {
        $dates = $responses->isEmpty() ? [] : self::proposedDates($responses->pluck('po_id')->unique());
        $responses->each(fn (self $r) => $r->setAttribute('new_delivery_date', $dates[$r->id] ?? null));
    }

    /** Counter-offers and partial quantities a manager hasn't decided on. */
    public function scopeAwaitingDecision(Builder $query): void
    {
        $query->whereIn('intent', self::NEEDS_DECISION)->whereNull('handled_at');
    }

    /** A yes or no typed in by staff that nobody has checked yet. */
    public function scopeAwaitingCheck(Builder $query): void
    {
        $query->whereIn('intent', self::NEEDS_CHECK)->whereNull('handled_at');
    }

    /**
     * Adds to each yes / no typed in by staff, for API answers (never saved):
     *  check: waiting | supplier (pressed the same button) | mismatch (pressed the other one)
     *         | manager | wrong (a manager found it untrue) | none (recorded before checks existed)
     *  check_comment, and ai_intent (how the AI read the message, if asked)
     */
    public static function attachChecks(Collection $responses): void
    {
        $typed = $responses->filter(fn (self $r) => $r->channel !== 'button' && in_array($r->intent, self::NEEDS_CHECK, true));
        if ($typed->isEmpty()) {
            return;
        }
        $logs = AuditLog::query()->whereIn('entity_id', $typed->pluck('po_id')->unique())->whereIn('action', ['VENDOR_REPLIED', 'REPLY_CHECKED'])
            ->orderBy('created_at')->orderBy('id')->get(['action', 'new_values'])->groupBy('action')
            ->map(fn ($g) => $g->keyBy(fn ($a) => $a->new_values['response_id'] ?? ''));
        $typed->each(function (self $r) use ($logs) {
            $check = $logs['REPLY_CHECKED'][$r->id]->new_values ?? null;
            $r->setAttribute('check', $r->handled_at === null ? 'waiting' : ($check['result'] ?? 'none'));
            $r->setAttribute('check_comment', $check['comment'] ?? null);
            $r->setAttribute('ai_intent', $logs['VENDOR_REPLIED'][$r->id]->new_values['ai_intent'] ?? null);
        });
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'po_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }
}
