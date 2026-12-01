<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * vendor_quotes (live, legacy). UNIQUE (request_id, vendor_id); quoted_price >= 0.
 * vendor_id -> vendors.id (legacy). Prices move to supplier_products.quoted_price.
 */
class VendorQuote extends Model
{
    use HasUuids;

    public $timestamps = false; // only quoted_at

    protected $table = 'vendor_quotes';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = ['request_id', 'vendor_id', 'quoted_price', 'quoted_by', 'quoted_at'];

    protected $casts = [
        'quoted_price' => 'decimal:2',
        'quoted_at' => 'datetime',
    ];

    public function request(): BelongsTo
    {
        return $this->belongsTo(ProcurementRequest::class, 'request_id');
    }
}
