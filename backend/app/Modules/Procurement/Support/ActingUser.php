<?php

namespace App\Modules\Procurement\Support;

use Illuminate\Support\Str;
use RuntimeException;

/**
 * The user procurement acts on behalf of: the ONE place that decides who
 * requested / created / approved / received something.
 *
 * Today it comes from .env (PROCUREMENT_ACTING_USER_ID / PROCUREMENT_ACTING_ROLE)
 * because the shared app login isn't built yet. When it is, only
 * fromConfig() / the middleware change (e.g. resolve from auth()->user()),
 * and no caller does.
 *
 * id() is a user_profiles.id (uuid), because requested_by, created_by,
 * approved_by, received_by and audit_log.user_id all reference user_profiles.
 */
final class ActingUser
{
    /** Roles as stored in user_profiles.role and approval_thresholds.role. */
    public const ROLES = ['buyer', 'manager', 'admin'];

    /** users.role (enum user_role) value mapped to the procurement role. */
    private const ROLE_ALIASES = ['staff' => 'buyer'];

    private function __construct(
        private readonly ?string $id,
        private readonly ?string $role,
        private readonly ?string $problem,
    ) {}

    public static function fromConfig(): self
    {
        $id = trim((string) config('procurement.acting_user.id'));
        $role = strtolower(trim((string) config('procurement.acting_user.role')));
        $role = self::ROLE_ALIASES[$role] ?? $role;

        if ($id === '' || $role === '') {
            return new self(null, null, 'PROCUREMENT_ACTING_USER_ID and PROCUREMENT_ACTING_ROLE are not set in backend/.env.');
        }
        if (! Str::isUuid($id)) {
            return new self(null, null, 'PROCUREMENT_ACTING_USER_ID must be a user_profiles.id (uuid).');
        }
        if (! in_array($role, self::ROLES, true)) {
            return new self(null, null, 'PROCUREMENT_ACTING_ROLE must be one of: buyer (or staff), manager, admin.');
        }

        return new self($id, $role, null);
    }

    /** Nobody on the staff: the supplier (email link) or the scheduler. Has no role; logged with user_id NULL. */
    public static function system(): self
    {
        return new self(null, null, 'This is an automatic step, not a staff action.');
    }

    public function isConfigured(): bool
    {
        return $this->problem === null;
    }

    public function problem(): ?string
    {
        return $this->problem;
    }

    /** user_profiles.id for requested_by / created_by / approved_by / received_by. */
    public function id(): string
    {
        return $this->id ?? throw new RuntimeException($this->problem ?? 'No acting user.');
    }

    public function role(): string
    {
        return $this->role ?? throw new RuntimeException($this->problem ?? 'No acting user.');
    }

    public function hasRole(string ...$roles): bool
    {
        return $this->role !== null && in_array($this->role, $roles, true);
    }

    /** Safe for API responses and audit rows (no secrets). */
    public function toArray(): array
    {
        return ['id' => $this->id, 'role' => $this->role, 'configured' => $this->isConfigured()];
    }
}
