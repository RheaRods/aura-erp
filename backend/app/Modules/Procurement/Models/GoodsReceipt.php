<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * goods_receipts (live). CHECK: quantity_received > 0.
 * received_by: uuid NOT NULL -> user_profiles.id. created_at only.
 */
class GoodsReceipt extends Model
{
    use HasUuids;

    const UPDATED_AT = null;

    protected $table = 'goods_receipts';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'po_id', 'po_line_id', 'quantity_received', 'received_by', 'received_date',
        'notes', 'quantity_accepted', 'is_over_receipt',
    ];

    protected $casts = [
        'quantity_received' => 'float',
        'quantity_accepted' => 'float',
        'received_date' => 'date',
        'is_over_receipt' => 'boolean',
    ];

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'po_id');
    }

    public function poLine(): BelongsTo
    {
        return $this->belongsTo(PoLine::class, 'po_line_id');
    }
}
