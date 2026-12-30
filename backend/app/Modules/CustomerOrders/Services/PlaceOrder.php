<?php

namespace App\Modules\CustomerOrders\Services;

use App\Modules\CustomerOrders\Models\Customer;
use App\Modules\CustomerOrders\Support\ApiException;
use App\Modules\CustomerOrders\Support\Money;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Places an order and holds its stock, all in one transaction: either the order,
 * its lines, its holds and its "placed" step are all saved, or nothing is.
 *
 * Writes only the four B2C1 tables. Never stock_ledger: the goods stay "held"
 * until the StockPostingService owner posts the SALE. Nothing is confirmed
 * here: the order waits for a manager ("ordered").
 */
class PlaceOrder
{
    /** Advisory-lock namespace for "selling product N" (Postgres only). */
    private const LOCK_SPACE = 7301;

    public function __construct(private readonly StockAvailability $stock) {}

    /**
     * @param  array<string, mixed>  $data  the validated request
     * @return array{0: object, 1: bool} the order row, and whether it was just made (false = a retry)
     */
    public function handle(Customer $customer, array $data): array
    {
        $lines = [];
        foreach ($data['items'] as $line) {
            $lines[(int) $line['product_id']] = (int) $line['quantity'];
        }
        ksort($lines);

        $draft = [
            'client_ref' => strtolower((string) $data['client_ref']),
            'fulfilment_type' => (string) $data['fulfilment_type'],
            'payment_method' => (string) $data['payment_method'],
            'contact_name' => $data['contact_name'] ?? null,
            'contact_phone' => (string) $data['contact_phone'],
            'delivery_address' => $data['fulfilment_type'] === 'delivery' ? ($data['delivery_address'] ?? null) : null,
            'customer_note' => $data['note'] ?? null,
        ];

        if ($earlier = $this->earlier($customer, $draft, $lines)) {
            return [$earlier, false];
        }

        try {
            $order = DB::transaction(fn () => $this->create($customer, $draft, $lines));
        } catch (UniqueConstraintViolationException) {
            // The same client_ref arrived twice at once and the other request won.
            $earlier = $this->earlier($customer, $draft, $lines);
            if ($earlier === null) {
                throw $this->reused();
            }

            return [$earlier, false];
        }

        return [$order, true];
    }

    /** The order already made with this client_ref, if it is the very same order. */
    private function earlier(Customer $customer, array $draft, array $lines): ?object
    {
        $order = DB::table('customer_orders')->where('client_ref', $draft['client_ref'])->first();
        if ($order === null) {
            return null;
        }

        $sameOrder = (int) $order->customer_id === (int) $customer->customer_id
            && $order->fulfilment_type === $draft['fulfilment_type']
            && $order->delivery_address === $draft['delivery_address']
            && $order->customer_note === $draft['customer_note']
            && $order->contact_phone === $draft['contact_phone']
            && $order->contact_name === $draft['contact_name']
            && $this->linesOf((int) $order->order_id) === $lines;

        if (! $sameOrder) {
            throw $this->reused();
        }

        return $order;
    }

    private function linesOf(int $orderId): array
    {
        $lines = DB::table('customer_order_items')
            ->where('order_id', $orderId)
            ->pluck('quantity', 'product_id')
            ->mapWithKeys(fn ($q, $p) => [(int) $p => (int) $q])
            ->all();
        ksort($lines);

        return $lines;
    }

    private function create(Customer $customer, array $draft, array $lines): object
    {
        $productIds = array_keys($lines);
        $this->lockProducts($productIds);

        $products = DB::table('item_master')
            ->whereIn('product_id', $productIds)
            ->get(['product_id', 'product_name', 'unit_of_measure', 'selling_price', 'status'])
            ->keyBy('product_id');

        // Counted after the lock, so two people cannot both take the last one.
        $free = $this->stock->freeFor($productIds);

        $short = [];
        foreach ($lines as $productId => $quantity) {
            $p = $products->get($productId);
            $sellable = $p !== null && $p->status === 'active' && $p->selling_price !== null;
            $left = $sellable ? ($free[$productId] ?? 0) : 0;
            if ($quantity > $left) {
                $short[] = [
                    'product_id' => $productId,
                    'product_name' => $p !== null ? (string) $p->product_name : 'A product',
                    'available_qty' => $left,
                    'sold' => $sellable,
                ];
            }
        }
        if ($short !== []) {
            throw $this->notEnough($short);
        }

        $now = now();
        $totalPaise = 0;
        $rows = [];
        foreach ($lines as $productId => $quantity) {
            $p = $products->get($productId);
            $pricePaise = Money::toPaise($p->selling_price);
            $linePaise = $pricePaise * $quantity;
            $totalPaise += $linePaise;
            $rows[] = [$p, $quantity, $pricePaise, $linePaise];
        }

        $orderId = DB::table('customer_orders')->insertGetId($draft + [
            'customer_id' => $customer->customer_id,
            'status' => 'ordered',
            'payment_status' => 'pending',
            'total_amount' => Money::fromPaise($totalPaise),
            'created_at' => $now,
            'updated_at' => $now,
        ], 'order_id');

        foreach ($rows as [$p, $quantity, $pricePaise, $linePaise]) {
            $itemId = DB::table('customer_order_items')->insertGetId([
                'order_id' => $orderId,
                'product_id' => (int) $p->product_id,
                'product_name' => (string) $p->product_name,
                'unit_of_measure' => $p->unit_of_measure,
                'unit_price' => Money::fromPaise($pricePaise),
                'quantity' => $quantity,
                'line_total' => Money::fromPaise($linePaise),
                'created_at' => $now,
            ], 'order_item_id');

            DB::table('stock_reservations')->insert([
                'order_id' => $orderId,
                'order_item_id' => $itemId,
                'product_id' => (int) $p->product_id,
                'quantity' => $quantity,
                'status' => 'active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        DB::table('customer_order_events')->insert([
            'order_id' => $orderId,
            'event_type' => 'placed',
            'from_status' => null,
            'to_status' => 'ordered',
            'actor_type' => 'customer',
            'actor_customer_id' => $customer->customer_id,
            'created_at' => $now,
        ]);

        return DB::table('customer_orders')->where('order_id', $orderId)->first();
    }

    /**
     * Postgres: one lock per product, always taken in the same (ascending) order, so two
     * checkouts never wait on each other in a circle. Released when the transaction ends.
     * SQLite (tests) runs one writer at a time anyway.
     */
    private function lockProducts(array $productIds): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }
        foreach ($productIds as $id) { // already sorted
            DB::select('select pg_advisory_xact_lock(?, ?)', [self::LOCK_SPACE, (int) $id]);
        }
    }

    private function notEnough(array $short): ApiException
    {
        $first = $short[0];
        $message = match (true) {
            ! $first['sold'] => "{$first['product_name']} is no longer sold.",
            $first['available_qty'] === 0 => "{$first['product_name']} just ran out.",
            default => "Only {$first['available_qty']} left of {$first['product_name']}.",
        };

        return new ApiException(409, 'not_enough_stock', $message, [
            'items' => array_map(fn ($s) => [
                'product_id' => $s['product_id'],
                'product_name' => $s['product_name'],
                'available_qty' => $s['available_qty'],
            ], $short),
        ]);
    }

    private function reused(): ApiException
    {
        return new ApiException(422, 'client_ref_reused', 'Your cart changed. Please place the order again.');
    }
}
