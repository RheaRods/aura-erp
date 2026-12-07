<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * po_lines (live). CHECKs: quantity > 0, unit_price >= 0.
 * po_id: uuid -> purchase_orders.id (ON DELETE CASCADE). created_at only.
 */
class PoLine extends Model
{
    use HasUuids;

    const UPDATED_AT = null;

    protected $table = 'po_lines';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'po_id', 'line_number', 'item_description', 'quantity', 'unit_price', 'product_id',
        'received_quantity',
        'procurement_request_id', // only once P7 has added the column: see Support\OrderRequests
        // line_total is GENERATED ALWAYS AS (quantity * unit_price): never write it
    ];

    protected $casts = [
        'line_number' => 'integer',
        'quantity' => 'float',
        'unit_price' => 'decimal:2',
        'line_total' => 'decimal:2',
        'received_quantity' => 'float',
        'product_id' => 'integer',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(ItemMaster::class, 'product_id', 'product_id');
    }

    public function request(): BelongsTo
    {
        return $this->belongsTo(ProcurementRequest::class, 'procurement_request_id');
    }

    public function purchaseOrder(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'po_id');
    }
}
