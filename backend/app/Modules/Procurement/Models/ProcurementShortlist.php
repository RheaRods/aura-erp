<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * procurement_shortlists (P1). Top 3 suppliers per request.
 * CHECKs: rank 1..3, source IN (ai, manual), status IN (proposed, approved, rejected).
 * UNIQUE (request_id, rank) and (request_id, supplier_id).
 */
class ProcurementShortlist extends Model
{
    use HasUuids;

    public const STATUSES = ['proposed', 'approved', 'rejected'];

    protected $table = 'procurement_shortlists';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'request_id', 'supplier_id', 'rank', 'scores', 'source', 'status', 'notes',
        'created_by', 'approved_by', 'approved_at', 'decision_comment',
    ];

    protected $casts = [
        'supplier_id' => 'integer',
        'rank' => 'integer',
        'scores' => 'array',
        'approved_at' => 'datetime',
    ];

    public function request(): BelongsTo
    {
        return $this->belongsTo(ProcurementRequest::class, 'request_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id', 'supplier_id');
    }
}
