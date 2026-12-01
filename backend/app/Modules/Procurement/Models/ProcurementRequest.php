<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * procurement_requests (live). Live CHECKs:
 *  - status   IN (draft, pending, approved, rejected, fulfilled)
 *  - priority IN (low, medium, high, urgent)
 * requested_by / approved_by: uuid -> user_profiles.id
 * vendor_id: uuid -> vendors.id (legacy; suppliers.supplier_id is proposed in P1 migrations)
 */
class ProcurementRequest extends Model
{
    use HasUuids;

    public const STATUSES = ['draft', 'pending', 'approved', 'rejected', 'fulfilled'];
    public const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

    protected $table = 'procurement_requests';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'request_number', 'title', 'description', 'requested_by', 'vendor_id', 'status',
        'total_estimate', 'required_date', 'product_name', 'quantity', 'priority',
        'location', 'reason', 'approved_by', 'approved_at',
    ];

    protected $casts = [
        'total_estimate' => 'decimal:2',
        'quantity' => 'float',
        'required_date' => 'date',
        'approved_at' => 'datetime',
    ];

    public function purchaseOrders(): HasMany
    {
        return $this->hasMany(PurchaseOrder::class, 'procurement_request_id');
    }

    public function vendorQuotes(): HasMany
    {
        return $this->hasMany(VendorQuote::class, 'request_id');
    }

    public function vendorAiScores(): HasMany
    {
        return $this->hasMany(VendorAiScore::class, 'request_id');
    }
}
