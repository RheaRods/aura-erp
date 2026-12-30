<?php

namespace App\Modules\CustomerOrders\Support;

/**
 * The words the customer sees, from the contract's "Status labels" table.
 * Kept in one place so every answer says the same thing.
 */
final class OrderText
{
    public static function statusLabel(string $status, string $fulfilment): string
    {
        return match ($status) {
            'ordered' => 'Waiting for the store',
            'confirmed' => 'Confirmed, being packed',
            'ready_for_pickup' => 'Ready to collect',
            'out_for_delivery' => 'On the way',
            'delivered' => $fulfilment === 'pickup' ? 'Collected' : 'Delivered',
            'not_delivered' => 'Delivery missed, the store will call you',
            'rejected' => 'Not accepted',
            'cancelled' => 'Cancelled',
            default => 'Order update',
        };
    }

    /** null = a step for the store only (hold_released, note): never shown to the customer. */
    public static function eventLabel(string $event, string $fulfilment): ?string
    {
        return match ($event) {
            'placed' => 'Order placed',
            'approved' => 'Confirmed by the store',
            'rejected' => 'Not accepted',
            'cancelled' => 'Cancelled',
            'ready_for_pickup' => 'Ready to collect',
            'out_for_delivery' => 'On the way',
            'delivered' => $fulfilment === 'pickup' ? 'Collected' : 'Delivered',
            'not_delivered' => 'Delivery missed',
            'payment_received' => 'Payment received',
            default => null,
        };
    }

    /** "You", "Store" or "Delivery". Staff names are never shown to customers. */
    public static function by(string $actorType, string $event, string $fulfilment): string
    {
        if ($actorType === 'customer') {
            return 'You';
        }
        $deliverySteps = ['out_for_delivery', 'delivered', 'not_delivered', 'payment_received'];

        return $fulfilment === 'delivery' && in_array($event, $deliverySteps, true) ? 'Delivery' : 'Store';
    }
}
