<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** item_master: master product table. READ-ONLY here (new items go through the insert-only ItemMasterWriter). */
class ItemMaster extends Model
{
    use ReadOnlyModel;

    protected $table = 'item_master';
    protected $primaryKey = 'product_id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false;

    protected $casts = [
        'product_id' => 'integer',
        'selling_price' => 'decimal:2',
        'reorder_level' => 'integer',
        'created_at' => 'datetime',
    ];

    public function supplierProducts(): HasMany
    {
        return $this->hasMany(SupplierProduct::class, 'product_id', 'product_id');
    }
}
