<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * vendor_quotes (live): the price a supplier gave for one request, after discount
 * (written by PriceRequestService). quoted_price >= 0. vendor_id is the old
 * vendors table and stays empty.
 */
class VendorQuote extends Model
{
    use HasUuids;

    public $timestamps = false; // only quoted_at

    protected $table = 'vendor_quotes';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = ['request_id', 'supplier_id', 'quoted_price', 'quoted_by', 'quoted_at'];

    protected $casts = [
        'supplier_id' => 'integer',
        'quoted_price' => 'decimal:2',
        'quoted_at' => 'datetime',
    ];

    public function request(): BelongsTo
    {
        return $this->belongsTo(ProcurementRequest::class, 'request_id');
    }
}
