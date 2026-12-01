<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * supplier_order_history: past deliveries per supplier/product. READ-ONLY here.
 * Note: po_id is integer and can't reference purchase_orders.id (uuid).
 * Procurement writing outcomes here (P2) needs the owner's OK first.
 */
class SupplierOrderHistory extends Model
{
    use ReadOnlyModel;

    protected $table = 'supplier_order_history';
    protected $primaryKey = 'history_id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false;

    protected $casts = [
        'history_id' => 'integer',
        'supplier_id' => 'integer',
        'po_id' => 'integer',
        'product_id' => 'integer',
        'order_date' => 'date:Y-m-d',
        'promised_delivery_date' => 'date:Y-m-d',
        'actual_delivery_date' => 'date:Y-m-d',
        'delay_days' => 'integer',
        'on_time' => 'boolean',
        'quantity' => 'integer',
        'unit_price' => 'decimal:2',
        'quality_issue' => 'boolean',
    ];

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(ItemMaster::class, 'product_id', 'product_id');
    }
}
