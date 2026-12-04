<?php

namespace App\Modules\Trends\Services;

use DomainException;
use InvalidArgumentException;

/**
 * The rules for approving, rejecting, ignoring and editing a recommendation.
 * Pure functions (no database), so they are easy to test.
 *
 * A decision never orders anything. "approved" only means "a person agreed";
 * Procurement still creates the purchase order.
 *
 * Statuses: pending | approved | rejected | ignored | sent_to_procurement
 * Only a "pending" item can be decided. Nothing here ever edits original_payload_json.
 */
final class DecisionRules
{
    public const MAX_QUANTITY = 100000;
    public const DEFAULT_PERSON = 'unknown (login not built yet)';

    /**
     * @param  array{status:string, recommend_qty:?int, edited:bool, payload:array}  $row
     * @param  array{quantity?:int, reason?:string, note?:string, decided_by?:string}  $input
     * @return array{status:string, recommend_qty:?int, edited:bool, rejection_reason:?string, payload:array}
     *
     * @throws DomainException          the item is not in a state that allows this (HTTP 409)
     * @throws InvalidArgumentException the input is not acceptable (HTTP 422)
     */
    public static function apply(string $action, array $row, array $input, string $now): array
    {
        if (! in_array($action, ['approve', 'reject', 'ignore', 'edit'], true)) {
            throw new InvalidArgumentException('Unknown action.');
        }
        if ($row['status'] !== 'pending') {
            throw new DomainException('This item is already '.$row['status'].'. Only pending items can be changed.');
        }

        $before = $row['recommend_qty'];
        $qty = $before;
        $edited = $row['edited'];
        $reason = null;

        $given = array_key_exists('quantity', $input) && $input['quantity'] !== null;
        if ($given) {
            $q = (int) $input['quantity'];
            if ($q < 1 || $q > self::MAX_QUANTITY) {
                throw new InvalidArgumentException('Quantity must be between 1 and '.self::MAX_QUANTITY.'.');
            }
            if ($q !== $before) {
                $edited = true;
            }
            $qty = $q;
        }

        $newStatus = 'pending';
        if ($action === 'approve') {
            if ($qty === null || $qty < 1) {
                throw new InvalidArgumentException('A quantity above 0 is needed to approve this item.');
            }
            $newStatus = 'approved';
        } elseif ($action === 'reject') {
            $reason = trim((string) ($input['reason'] ?? ''));
            if ($reason === '') {
                throw new InvalidArgumentException('A reason is needed to reject this item.');
            }
            $newStatus = 'rejected';
        } elseif ($action === 'ignore') {
            $newStatus = 'ignored';
            $qty = $before;      // an ignore never changes the suggested quantity
            $edited = $row['edited'];
        } elseif ($action === 'edit') {
            if (! $given) {
                throw new InvalidArgumentException('Send a quantity to edit.');
            }
        }

        $payload = $row['payload'];
        $payload['history'] = $payload['history'] ?? [];
        $payload['history'][] = [
            'action' => $action,
            'by' => trim((string) ($input['decided_by'] ?? '')) ?: self::DEFAULT_PERSON,
            'at' => $now,
            'from_status' => $row['status'],
            'to_status' => $newStatus,
            'quantity_before' => $before,
            'quantity_after' => $qty,
            'note' => isset($input['note']) ? trim((string) $input['note']) : null,
        ];

        return [
            'status' => $newStatus,
            'recommend_qty' => $qty,
            'edited' => $edited,
            'rejection_reason' => $reason,
            'payload' => $payload,
        ];
    }
}


