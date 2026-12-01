<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * supplier_products: which supplier sells which product, at what quoted price
 * (Akancha's module). READ-ONLY here.
 * product_match_score: enum product_match_score (high | medium | low).
 */
class SupplierProduct extends Model
{
    use ReadOnlyModel;

    protected $table = 'supplier_products';
    protected $primaryKey = 'id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false;

    protected $casts = [
        'id' => 'integer',
        'supplier_id' => 'integer',
        'product_id' => 'integer',
        'quoted_price' => 'decimal:2',
        'fetched_at' => 'datetime',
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
