<?php

namespace App\Modules\Procurement\Support;

/**
 * Purchase order statuses (purchase_orders.status is text).
 *
 * The live CHECK constraint purchase_orders_status_check currently allows only
 * the LEGACY set. The P1 migration replaces it with LEGACY + TARGET. Until the
 * DB owner applies it, keep PROCUREMENT_PO_STATUS_CHECK=legacy, so canStore()
 * refuses the new statuses before the database does.
 */
final class PurchaseOrderStatus
{
    // Target flow (PROCUREMENT_BRIEF.md)
    public const DRAFT = 'draft';
    public const PENDING_APPROVAL = 'pending_approval';
    public const APPROVED = 'approved';
    public const SENT = 'sent';
    public const CONFIRMED = 'confirmed';
    public const DECLINED = 'declined';
    public const DISPATCHED = 'dispatched';
    public const OUT_FOR_DELIVERY = 'out_for_delivery';
    public const DELIVERED = 'delivered';
    public const CANCELLED = 'cancelled';
    /** Part of it arrived, the rest was cancelled. */
    public const CLOSED = 'closed';

    public const ALL = [
        self::DRAFT, self::PENDING_APPROVAL, self::APPROVED, self::SENT, self::CONFIRMED,
        self::DECLINED, self::DISPATCHED, self::OUT_FOR_DELIVERY, self::DELIVERED, self::CANCELLED, self::CLOSED,
    ];

    /** Exactly what the live purchase_orders_status_check allows today. */
    public const LEGACY_CHECK = ['draft', 'sent', 'partially_received', 'received', 'closed', 'cancelled'];

    /** Allowed transitions in the target flow. */
    public const TRANSITIONS = [
        // draft -> sent is allowed when the draft already carries an approval
        // (rank #1 after the top-3 approval, or an auto-approved fallback).
        self::DRAFT => [self::PENDING_APPROVAL, self::APPROVED, self::SENT, self::CANCELLED],
        self::PENDING_APPROVAL => [self::APPROVED, self::DRAFT, self::CANCELLED],
        self::APPROVED => [self::SENT, self::CANCELLED],
        self::SENT => [self::CONFIRMED, self::DECLINED, self::CANCELLED],
        // confirmed -> sent: a hand-typed "yes" turned out to be wrong.
        self::CONFIRMED => [self::SENT, self::DISPATCHED, self::OUT_FOR_DELIVERY, self::DELIVERED, self::CANCELLED, self::CLOSED],
        self::DISPATCHED => [self::OUT_FOR_DELIVERY, self::DELIVERED, self::CANCELLED, self::CLOSED],
        self::OUT_FOR_DELIVERY => [self::DELIVERED, self::CANCELLED, self::CLOSED],
        self::DECLINED => [],
        // Marked delivered by hand, but not everything was there.
        self::DELIVERED => [self::CANCELLED, self::CLOSED],
        self::CANCELLED => [],
        self::CLOSED => [],
    ];

    /** Statuses the live database accepts right now. */
    public static function storable(): array
    {
        return config('procurement.po_status_check') === 'v2'
            ? array_values(array_unique(array_merge(self::LEGACY_CHECK, self::ALL)))
            : self::LEGACY_CHECK;
    }

    public static function canStore(string $status): bool
    {
        return in_array($status, self::storable(), true);
    }

    public static function canTransition(string $from, string $to): bool
    {
        return in_array($to, self::TRANSITIONS[$from] ?? [], true);
    }
}
