<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * vendor_responses (P1). Every supplier reply to a PO.
 * CHECKs: channel IN (button, email, manual);
 *         intent IN (confirm, decline, counter, partial, question).
 * A counter / partial reply with handled_at NULL is waiting for a manager.
 */
class VendorResponse extends Model
{
    use HasUuids;

    public const CHANNELS = ['button', 'email', 'manual'];
    public const INTENTS = ['confirm', 'decline', 'counter', 'partial', 'question'];
    public const NEEDS_DECISION = ['counter', 'partial'];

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

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'po_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }
}
