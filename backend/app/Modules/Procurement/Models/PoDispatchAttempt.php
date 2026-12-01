<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * po_dispatch_attempts (P1). One row each time a PO is sent to a supplier.
 * CHECKs: rank 1..3, outcome IN (pending, confirmed, declined, timeout, cancelled).
 */
class PoDispatchAttempt extends Model
{
    use HasUuids;

    public const OUTCOMES = ['pending', 'confirmed', 'declined', 'timeout', 'cancelled'];

    protected $table = 'po_dispatch_attempts';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = ['po_id', 'supplier_id', 'rank', 'sent_at', 'deadline_at', 'reminder_sent_at', 'outcome'];

    protected $casts = [
        'supplier_id' => 'integer',
        'rank' => 'integer',
        'sent_at' => 'datetime',
        'deadline_at' => 'datetime',
        'reminder_sent_at' => 'datetime',
    ];

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'po_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }
}
