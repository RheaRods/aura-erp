<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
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
    public const TYPES = ['reorder', 'new_item']; // request_type CHECK (P2a)
    public const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

    protected $table = 'procurement_requests';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'request_number', 'title', 'description', 'requested_by', 'vendor_id', 'status',
        'total_estimate', 'required_date', 'product_name', 'quantity', 'priority',
        'location', 'reason', 'approved_by', 'approved_at', 'product_id', 'supplier_id',
        // P2a
        'request_type', 'source_recommendation_id', 'source_opportunity_id', 'category', 'brand', 'unit_of_measure',
    ];

    protected $casts = [
        'total_estimate' => 'decimal:2',
        'quantity' => 'float',
        'required_date' => 'date:Y-m-d',
        'approved_at' => 'datetime',
        'product_id' => 'integer',
        'supplier_id' => 'integer',
        'source_recommendation_id' => 'integer',
        'source_opportunity_id' => 'integer',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(ItemMaster::class, 'product_id', 'product_id');
    }

    /** Rank-1 supplier once the shortlist is approved. */
    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }

    public function shortlist(): HasMany
    {
        return $this->hasMany(ProcurementShortlist::class, 'request_id')->orderBy('rank');
    }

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
