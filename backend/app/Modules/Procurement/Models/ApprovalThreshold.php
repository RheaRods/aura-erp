<?php

namespace App\Modules\Procurement\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/** approval_thresholds (live). CHECK role IN (buyer, manager, admin). */
class ApprovalThreshold extends Model
{
    use HasUuids;

    public const ROLES = ['buyer', 'manager', 'admin'];

    protected $table = 'approval_thresholds';
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = ['role', 'max_amount', 'is_active'];

    protected $casts = [
        'max_amount' => 'decimal:2',
        'is_active' => 'boolean',
    ];

    /** Highest active limit for a role, or null if none is configured. */
    public static function limitFor(string $role): ?string
    {
        return static::query()->where('role', $role)->where('is_active', true)->max('max_amount');
    }
}
