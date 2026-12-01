<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** vendor_ai_scores (live, legacy scoring output). vendor_id -> vendors.id. */
class VendorAiScore extends Model
{
    use HasUuids;

    public $timestamps = false; // only evaluated_at

    protected $table = 'vendor_ai_scores';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'request_id', 'vendor_id', 'price_score', 'delivery_score', 'reliability_score',
        'risk_score', 'performance_score', 'dimensions_scored', 'composite_score',
        'confidence', 'evidence', 'rank', 'evaluated_at',
    ];

    protected $casts = [
        'price_score' => 'float',
        'delivery_score' => 'float',
        'reliability_score' => 'float',
        'risk_score' => 'float',
        'performance_score' => 'float',
        'dimensions_scored' => 'integer',
        'composite_score' => 'float',
        'confidence' => 'float',
        'evidence' => 'array',
        'rank' => 'integer',
        'evaluated_at' => 'datetime',
    ];

    public function request(): BelongsTo
    {
        return $this->belongsTo(ProcurementRequest::class, 'request_id');
    }
}
