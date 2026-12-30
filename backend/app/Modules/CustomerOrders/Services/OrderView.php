<?php

namespace App\Modules\CustomerOrders\Services;

use App\Modules\CustomerOrders\Support\Money;
use App\Modules\CustomerOrders\Support\OrderText;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Turns order rows into the contract's "An order". Read only. */
class OrderView
{
    /** Times go out in India time, e.g. "2026-12-20T10:15:00+05:30". */
    public const ZONE = 'Asia/Kolkata';

    public function full(object $order): array
    {
        $items = DB::table('customer_order_items')
            ->where('order_id', $order->order_id)
            ->orderBy('order_item_id')
            ->get();

        $events = DB::table('customer_order_events')
            ->where('order_id', $order->order_id)
            ->orderByDesc('created_at')
            ->orderByDesc('event_id')
            ->get();

        $fulfilment = (string) $order->fulfilment_type;
        $history = [];
        foreach ($events as $e) {
            $label = OrderText::eventLabel((string) $e->event_type, $fulfilment);
            if ($label === null) {
                continue; // store-only steps
            }
            $history[] = [
                'event_type' => (string) $e->event_type,
                'label' => $label,
                'by' => OrderText::by((string) $e->actor_type, (string) $e->event_type, $fulfilment),
                'at' => self::time($e->created_at),
            ];
        }

        return $this->summary($order) + [
            'items' => $items->map(fn ($i) => [
                'product_id' => (int) $i->product_id,
                'product_name' => (string) $i->product_name,
                'unit_of_measure' => $i->unit_of_measure,
                'unit_price' => Money::format($i->unit_price),
                'quantity' => (int) $i->quantity,
                'line_total' => Money::format($i->line_total),
            ])->all(),
            'history' => $history,
        ];
    }

    /** The order without items and history, for the list. */
    public function summary(object $order): array
    {
        $status = (string) $order->status;
        $fulfilment = (string) $order->fulfilment_type;

        return [
            'order_id' => (int) $order->order_id,
            'status' => $status,
            'status_label' => OrderText::statusLabel($status, $fulfilment),
            'fulfilment_type' => $fulfilment,
            'payment_method' => (string) $order->payment_method,
            'payment_status' => (string) $order->payment_status,
            'total_amount' => Money::format($order->total_amount),
            'contact_name' => $order->contact_name,
            'contact_phone' => (string) $order->contact_phone,
            'delivery_address' => $order->delivery_address,
            'note' => $order->customer_note,
            'reject_reason' => $order->reject_reason,
            'can_cancel' => $status === 'ordered',
            'created_at' => self::time($order->created_at),
        ];
    }

    public static function time(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        // Postgres gives the zone; SQLite (tests) gives none, and the app writes UTC.
        return Carbon::parse((string) $value, 'UTC')->setTimezone(self::ZONE)->toIso8601String();
    }
}
