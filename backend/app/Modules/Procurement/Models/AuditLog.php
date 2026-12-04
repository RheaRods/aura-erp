<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * audit_log (live). Append-only decision trail; write through AuditLogger.
 * user_id: uuid -> user_profiles.id. entity_id: uuid.
 * CHECK entity_type IN (procurement_request, purchase_order, vendor,
 * goods_receipt, vendor_evaluation). created_at only.
 */
class AuditLog extends Model
{
    use HasUuids;

    const UPDATED_AT = null;

    public const ENTITY_TYPES = [
        'procurement_request', 'purchase_order', 'vendor', 'goods_receipt', 'vendor_evaluation',
        // added by P1 (audit_log_entity_type_check widened)
        'procurement_shortlist', 'po_dispatch_attempt', 'vendor_response',
    ];

    protected $table = 'audit_log';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = ['user_id', 'action', 'entity_type', 'entity_id', 'old_values', 'new_values'];

    protected $casts = [
        'old_values' => 'array',
        'new_values' => 'array',
    ];

    protected static function booted(): void
    {
        // Audit rows are never edited or removed.
        static::updating(fn () => throw new \LogicException('audit_log rows are append-only.'));
        static::deleting(fn () => throw new \LogicException('audit_log rows are append-only.'));
    }

    /** Dispatch attempts that were emailed from here (there is no column for it). */
    public static function emailedAttemptIds(iterable $poIds): array
    {
        return self::query()->whereIn('entity_id', $poIds)->where('action', 'PO_SENT')->get(['new_values'])
            ->filter(fn ($a) => ($a->new_values['channel'] ?? null) === 'email')
            ->map(fn ($a) => $a->new_values['attempt_id'])
            ->values()->all();
    }
}
