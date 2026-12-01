<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Support\Str;
use InvalidArgumentException;

/**
 * Writes the procurement decision trail to audit_log, AI and manual actions
 * alike. Columns: user_id (uuid -> user_profiles), action, entity_type,
 * entity_id (uuid), old_values, new_values (jsonb).
 *
 * entity_type must pass the live audit_log_entity_type_check. Until the P1
 * migration widens it, sub-entities (shortlist, dispatch attempt, vendor
 * response) are logged against their parent with $subEntity recorded in
 * new_values.sub_entity.
 */
class AuditLogger
{
    public function __construct(private readonly ActingUser $actingUser) {}

    public function log(
        string $action,
        string $entityType,
        ?string $entityId = null,
        ?array $oldValues = null,
        ?array $newValues = null,
        ?string $subEntity = null,
    ): AuditLog {
        if (! in_array($entityType, AuditLog::ENTITY_TYPES, true)) {
            throw new InvalidArgumentException(sprintf(
                'audit_log.entity_type "%s" is not allowed by the live CHECK (allowed: %s).',
                $entityType,
                implode(', ', AuditLog::ENTITY_TYPES),
            ));
        }
        if ($entityId !== null && ! Str::isUuid($entityId)) {
            throw new InvalidArgumentException('audit_log.entity_id must be a uuid.');
        }

        if ($subEntity !== null) {
            $newValues = ['sub_entity' => $subEntity] + ($newValues ?? []);
        }

        return AuditLog::create([
            // null = system action (allowed: audit_log.user_id is nullable)
            'user_id' => $this->actingUser->isConfigured() ? $this->actingUser->id() : null,
            'action' => strtoupper($action),
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'old_values' => $oldValues,
            'new_values' => $newValues,
        ]);
    }
}
