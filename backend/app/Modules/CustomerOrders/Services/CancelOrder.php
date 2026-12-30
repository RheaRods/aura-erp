<?php

namespace App\Modules\CustomerOrders\Services;

use App\Modules\CustomerOrders\Models\Customer;
use App\Modules\CustomerOrders\Support\ApiException;
use Illuminate\Support\Facades\DB;

/**
 * The customer cancels their own order, only while it is still "ordered"
 * (before the manager decides). Its holds are released, so the stock is free again.
 */
class CancelOrder
{
    public function handle(Customer $customer, int $orderId, ?string $reason): object
    {
        return DB::transaction(function () use ($customer, $orderId, $reason) {
            // Locks the row: a manager approving at the same moment waits, then sees "cancelled".
            $order = DB::table('customer_orders')
                ->where('order_id', $orderId)
                ->where('customer_id', $customer->customer_id)
                ->lockForUpdate()
                ->first();

            if ($order === null) {
                throw new ApiException(404, 'not_found', 'We could not find that order.');
            }
            if ($order->status !== 'ordered') {
                throw new ApiException(409, 'cannot_cancel', 'This order can no longer be cancelled. The store has already decided on it.');
            }

            $now = now();
            $reason = $reason !== null && trim($reason) !== '' ? trim($reason) : null;

            DB::table('customer_orders')->where('order_id', $orderId)->update([
                'status' => 'cancelled',
                'updated_at' => $now,
            ]);

            $released = DB::table('stock_reservations')
                ->where('order_id', $orderId)
                ->where('status', 'active')
                ->update([
                    'status' => 'released',
                    'released_at' => $now,
                    'release_reason' => 'cancelled by the customer',
                    'updated_at' => $now,
                ]);

            DB::table('customer_order_events')->insert([
                'order_id' => $orderId,
                'event_type' => 'cancelled',
                'from_status' => 'ordered',
                'to_status' => 'cancelled',
                'actor_type' => 'customer',
                'actor_customer_id' => $customer->customer_id,
                'note' => $reason,
                'created_at' => $now,
            ]);

            if ($released > 0) {
                DB::table('customer_order_events')->insert([
                    'order_id' => $orderId,
                    'event_type' => 'hold_released',
                    'actor_type' => 'system',
                    'note' => 'cancelled by the customer',
                    'created_at' => $now,
                ]);
            }

            return DB::table('customer_orders')->where('order_id', $orderId)->first();
        });
    }
}
