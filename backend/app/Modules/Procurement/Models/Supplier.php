<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * suppliers: master vendor table (Akancha's module). READ-ONLY here
 * (only SupplierWriter adds, corrects and deletes them).
 * source: enum supplier_source (existing | discovered).
 */
class Supplier extends Model
{
    use ReadOnlyModel;

    protected $table = 'suppliers';
    protected $primaryKey = 'supplier_id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false; // created_at only, set by the DB

    protected $casts = [
        'supplier_id' => 'integer',
        'latitude' => 'float',
        'longitude' => 'float',
        'rating' => 'float',
        'is_previous_supplier' => 'boolean',
        'created_at' => 'datetime',
    ];

    public function products(): HasMany
    {
        return $this->hasMany(SupplierProduct::class, 'supplier_id', 'supplier_id');
    }

    public function purchaseOrders(): HasMany
    {
        return $this->hasMany(PurchaseOrder::class, 'supplier_id', 'supplier_id');
    }

    public function orderHistory(): HasMany
    {
        return $this->hasMany(SupplierOrderHistory::class, 'supplier_id', 'supplier_id');
    }
}
