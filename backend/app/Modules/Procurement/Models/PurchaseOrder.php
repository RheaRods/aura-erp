<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use LogicException;

/**
 * purchase_orders (live).
 *  - status: text; live CHECK allows only the legacy set (see PurchaseOrderStatus)
 *  - vendor_confirmation_status: CHECK IN (pending, confirmed, rejected)
 *  - created_via: text NOT NULL DEFAULT 'manual' (values: manual | ai)
 *  - vendor_id: uuid NOT NULL -> vendors.id (legacy)
 *  - created_by / approved_by: uuid -> user_profiles.id
 */
class PurchaseOrder extends Model
{
    use HasUuids;

    public const CONFIRMATION_STATUSES = ['pending', 'confirmed', 'rejected'];
    public const CREATED_VIA = ['manual', 'ai'];

    protected $table = 'purchase_orders';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'po_number', 'procurement_request_id', 'vendor_id', 'status', 'total_amount',
        'order_date', 'expected_delivery', 'created_by', 'approved_by', 'approved_at',
        'vendor_confirmed_at', 'vendor_confirmation_status', 'cancellation_reason', 'created_via', 'supplier_id',
    ];

    protected $casts = [
        'total_amount' => 'decimal:2',
        'order_date' => 'date:Y-m-d',
        'expected_delivery' => 'date:Y-m-d',
        'approved_at' => 'datetime',
        'vendor_confirmed_at' => 'datetime',
        'supplier_id' => 'integer',
    ];

    protected static function booted(): void
    {
        // Refuse a status the live CHECK constraint would reject, with a clear
        // message instead of a raw SQL error.
        static::saving(function (PurchaseOrder $po) {
            if ($po->isDirty('status') && $po->status !== null && ! PurchaseOrderStatus::canStore($po->status)) {
                throw new LogicException(sprintf(
                    'PO status "%s" is not allowed by the live purchase_orders_status_check yet (allowed: %s). '
                    .'Apply the P1 status migration first.',
                    $po->status,
                    implode(', ', PurchaseOrderStatus::storable()),
                ));
            }
        });
    }

    public function request(): BelongsTo
    {
        return $this->belongsTo(ProcurementRequest::class, 'procurement_request_id');
    }

    public function lines(): HasMany
    {
        return $this->hasMany(PoLine::class, 'po_id')->orderBy('line_number');
    }

    public function goodsReceipts(): HasMany
    {
        return $this->hasMany(GoodsReceipt::class, 'po_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }

    public function dispatchAttempts(): HasMany
    {
        return $this->hasMany(PoDispatchAttempt::class, 'po_id')->orderBy('created_at');
    }

    public function vendorResponses(): HasMany
    {
        return $this->hasMany(VendorResponse::class, 'po_id')->orderBy('received_at');
    }
}
