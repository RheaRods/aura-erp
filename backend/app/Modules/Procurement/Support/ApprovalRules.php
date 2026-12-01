<?php

namespace App\Modules\Procurement\Support;

use App\Modules\Procurement\Models\ApprovalThreshold;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;

/**
 * One place for "who may do what" and approval limits (approval_thresholds).
 * Replaces the auth.uid()-based rules in the old DB functions, which don't
 * work from Laravel.
 */
class ApprovalRules
{
    public const APPROVER_ROLES = ['manager', 'admin'];

    public function __construct(private readonly ActingUser $actingUser) {}

    /** @throws AuthorizationException */
    public function requireRole(string ...$roles): void
    {
        if (! $this->actingUser->hasRole(...$roles)) {
            throw new AuthorizationException('This action needs one of these roles: '.implode(', ', $roles).'.');
        }
    }

    /** Highest active limit for a role, or null if none is configured. */
    public function limitForRole(string $role): ?float
    {
        $limit = ApprovalThreshold::limitFor($role);

        return $limit === null ? null : (float) $limit;
    }

    public function limitForActingUser(): ?float
    {
        return $this->limitForRole($this->actingUser->role());
    }

    /** Role of a user_profiles row (for "the original approver's limit"). */
    public function roleOfUser(?string $userId): ?string
    {
        return $userId ? DB::table('user_profiles')->where('id', $userId)->value('role') : null;
    }

    /**
     * Acting user approves an amount: needs an approver role, must not be the
     * requester (unless allow_self_approval), and must stay within the limit.
     */
    public function assertCanApprove(float $amount, ?string $requesterId, string $what): void
    {
        $this->requireRole(...self::APPROVER_ROLES);

        if (! config('procurement.allow_self_approval') && $requesterId !== null && $requesterId === $this->actingUser->id()) {
            throw new ProcurementException("You requested this, so someone else has to approve the {$what}. (Set PROCUREMENT_ALLOW_SELF_APPROVAL=true to allow this while testing with one acting user.)", 403);
        }

        $limit = $this->limitForActingUser();
        if ($limit === null) {
            throw new ProcurementException("No active approval limit is set for the role \"{$this->actingUser->role()}\" in approval_thresholds.", 403);
        }
        if ($amount > $limit) {
            throw new ProcurementException(sprintf('The %s total ₹%s is above your approval limit of ₹%s.', $what, number_format($amount, 2), number_format($limit, 2)), 403);
        }
    }
}
