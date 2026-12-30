<?php

namespace Tests\Feature\CustomerOrders;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** Place, list, details and cancel, as the contract's "Orders" section. */
class OrdersTest extends CustomerTestCase
{
    private int $rice;

    private int $atta;

    private string $token;

    protected function setUp(): void
    {
        parent::setUp();
        $this->createOrderTables();
        $this->rice = $this->product(['product_name' => 'Basmati rice 5 kg', 'unit_of_measure' => 'bag', 'selling_price' => '450.00'], 10);
        $this->atta = $this->product(['product_name' => 'Wheat atta 10 kg', 'unit_of_measure' => 'bag', 'selling_price' => '450.00'], 3);
        $this->token = $this->customerToken();
    }

    private function order(array $overrides = [], ?string $token = null): array
    {
        return array_merge([
            'client_ref' => (string) Str::uuid(),
            'fulfilment_type' => 'delivery',
            'payment_method' => 'cod',
            'contact_name' => 'Priya',
            'contact_phone' => '9876543210',
            'delivery_address' => 'Flat 4, Sea View, Panaji',
            'note' => 'Ring the bell twice',
            'items' => [['product_id' => $this->rice, 'quantity' => 2], ['product_id' => $this->atta, 'quantity' => 1]],
        ], $overrides);
    }

    private function place(array $body, ?string $token = null): TestResponse
    {
        return $this->asCustomer($token ?? $this->token)->postJson('/api/customer/orders', $body);
    }

    private function free(int $productId): ?int
    {
        $p = $this->asCustomer($this->token)->getJson("/api/customer/products/{$productId}")->json('product');

        return $p['availability'] === 'in_stock' ? 99 : ($p['available_qty'] ?? 0);
    }

    public function test_a_delivery_order_is_saved_held_and_shaped_like_the_contract(): void
    {
        $res = $this->place($this->order())->assertStatus(201);

        $o = $res->json('order');
        $this->assertSame([
            'order_id', 'status', 'status_label', 'fulfilment_type', 'payment_method', 'payment_status', 'total_amount',
            'contact_name', 'contact_phone', 'delivery_address', 'note', 'reject_reason', 'can_cancel', 'created_at', 'items', 'history',
        ], array_keys($o));
        $this->assertSame('ordered', $o['status']);
        $this->assertSame('Waiting for the store', $o['status_label']);
        $this->assertSame(['delivery', 'cod', 'pending'], [$o['fulfilment_type'], $o['payment_method'], $o['payment_status']]);
        $this->assertSame('1350.00', $o['total_amount']);
        $this->assertSame('Ring the bell twice', $o['note']);
        $this->assertTrue($o['can_cancel']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+05:30$/', $o['created_at']);
        $this->assertSame([
            ['product_id' => $this->rice, 'product_name' => 'Basmati rice 5 kg', 'unit_of_measure' => 'bag', 'unit_price' => '450.00', 'quantity' => 2, 'line_total' => '900.00'],
            ['product_id' => $this->atta, 'product_name' => 'Wheat atta 10 kg', 'unit_of_measure' => 'bag', 'unit_price' => '450.00', 'quantity' => 1, 'line_total' => '450.00'],
        ], $o['items']);
        $this->assertSame([['event_type' => 'placed', 'label' => 'Order placed', 'by' => 'You', 'at' => $o['created_at']]], $o['history']);

        $this->assertSame(2, DB::table('stock_reservations')->where('status', 'active')->count());
        $this->assertSame(8, $this->free($this->rice) === 99 ? 8 : -1); // 10 - 2 = 8: still more than 5
        $this->assertSame(2, $this->free($this->atta));                  // 3 - 1 = 2 left
    }

    public function test_prices_come_from_the_database_never_from_the_app(): void
    {
        $body = $this->order(['items' => [['product_id' => $this->rice, 'quantity' => 1, 'unit_price' => '1.00']], 'total_amount' => '1.00']);

        $this->place($body)->assertStatus(201)
            ->assertJsonPath('order.total_amount', '450.00')
            ->assertJsonPath('order.items.0.unit_price', '450.00');
    }

    public function test_a_pickup_order_pays_at_the_store_and_keeps_no_address(): void
    {
        $this->place($this->order(['fulfilment_type' => 'pickup', 'payment_method' => 'pos_instore']))
            ->assertStatus(201)
            ->assertJsonPath('order.fulfilment_type', 'pickup')
            ->assertJsonPath('order.payment_method', 'pos_instore')
            ->assertJsonPath('order.delivery_address', null);
    }

    public function test_wrong_pairings_and_fields_get_422_on_the_right_field(): void
    {
        $cases = [
            'payment_method' => [['fulfilment_type' => 'delivery', 'payment_method' => 'pos_instore'], ['fulfilment_type' => 'pickup', 'payment_method' => 'cod'], ['payment_method' => 'upi']],
            'delivery_address' => [['delivery_address' => null], ['delivery_address' => '   '], ['delivery_address' => 'Goa']],
            'contact_phone' => [['contact_phone' => '12345'], ['contact_phone' => '+919876543210']],
            'client_ref' => [['client_ref' => 'not-a-uuid']],
            'fulfilment_type' => [['fulfilment_type' => 'drone']],
            'items' => [
                ['items' => []],
                ['items' => [['product_id' => $this->rice, 'quantity' => 0]]],
                ['items' => [['product_id' => $this->rice, 'quantity' => 21]]],
                ['items' => [['product_id' => $this->rice, 'quantity' => 1], ['product_id' => $this->rice, 'quantity' => 1]]],
                ['items' => array_map(fn ($i) => ['product_id' => $i, 'quantity' => 1], range(1, 31))],
            ],
        ];
        foreach ($cases as $field => $bodies) {
            foreach ($bodies as $change) {
                $this->place($this->order($change))
                    ->assertStatus(422)
                    ->assertJsonPath('details.field', $field);
            }
        }
        $this->assertSame(0, DB::table('customer_orders')->count());
    }

    public function test_not_enough_stock_lists_every_short_line_and_saves_nothing(): void
    {
        $stopped = $this->product(['product_name' => 'Old biscuits', 'status' => 'inactive'], 50);

        $res = $this->place($this->order(['items' => [
            ['product_id' => $this->rice, 'quantity' => 2],   // fine
            ['product_id' => $this->atta, 'quantity' => 5],   // only 3
            ['product_id' => $stopped, 'quantity' => 1],      // not sold any more
            ['product_id' => 999999, 'quantity' => 1],        // never existed
        ]]))->assertStatus(409);

        $res->assertJsonPath('error', 'not_enough_stock')
            ->assertJsonPath('message', 'Only 3 left of Wheat atta 10 kg.');
        $this->assertSame([
            ['product_id' => $this->atta, 'product_name' => 'Wheat atta 10 kg', 'available_qty' => 3],
            ['product_id' => $stopped, 'product_name' => 'Old biscuits', 'available_qty' => 0],
            ['product_id' => 999999, 'product_name' => 'A product', 'available_qty' => 0],
        ], $res->json('details.items'));

        foreach (['customer_orders', 'customer_order_items', 'stock_reservations', 'customer_order_events'] as $t) {
            $this->assertSame(0, DB::table($t)->count(), $t);
        }
    }

    public function test_stock_held_by_another_order_cannot_be_sold_twice(): void
    {
        $this->place($this->order(['items' => [['product_id' => $this->atta, 'quantity' => 3]]]))->assertStatus(201);

        $other = $this->customerToken('9123456780');
        $this->place($this->order(['items' => [['product_id' => $this->atta, 'quantity' => 1]]]), $other)
            ->assertStatus(409)
            ->assertJsonPath('message', 'Wheat atta 10 kg just ran out.')
            ->assertJsonPath('details.items.0.available_qty', 0);
    }

    public function test_the_same_client_ref_twice_makes_one_order(): void
    {
        $body = $this->order();
        $first = $this->place($body)->assertStatus(201)->json('order.order_id');
        $again = $this->place($body)->assertStatus(200)->json('order.order_id');

        $this->assertSame($first, $again);
        $this->assertSame(1, DB::table('customer_orders')->count());
        $this->assertSame(2, DB::table('stock_reservations')->count());

        // same client_ref with different capital letters is still the same one
        $this->place(array_merge($body, ['client_ref' => strtoupper($body['client_ref'])]))->assertStatus(200);
    }

    public function test_an_old_client_ref_with_a_different_cart_is_refused(): void
    {
        $body = $this->order();
        $this->place($body)->assertStatus(201);

        foreach ([
            ['items' => [['product_id' => $this->rice, 'quantity' => 3]]],
            ['note' => 'Different note'],
            ['delivery_address' => 'House 9, Margao'],
            ['fulfilment_type' => 'pickup', 'payment_method' => 'pos_instore'],
        ] as $change) {
            $this->place(array_merge($body, $change))
                ->assertStatus(422)
                ->assertJsonPath('error', 'client_ref_reused');
        }

        // another customer can never pick up someone else's order by its client_ref
        $this->place($body, $this->customerToken('9123456780'))->assertStatus(422)->assertJsonPath('error', 'client_ref_reused');
        $this->assertSame(1, DB::table('customer_orders')->count());
    }

    public function test_the_list_shows_only_my_orders_newest_first_without_lines(): void
    {
        $a = $this->place($this->order(['items' => [['product_id' => $this->rice, 'quantity' => 1]]]))->json('order.order_id');
        $this->travel(1)->minutes();
        $b = $this->place($this->order(['items' => [['product_id' => $this->rice, 'quantity' => 1]]]))->json('order.order_id');
        $this->place($this->order(['items' => [['product_id' => $this->rice, 'quantity' => 1]]]), $this->customerToken('9123456780'));

        $res = $this->asCustomer($this->token)->getJson('/api/customer/orders')->assertOk();
        $this->assertSame([$b, $a], array_column($res->json('data'), 'order_id'));
        $this->assertSame(['page' => 1, 'per_page' => 20, 'total' => 2], $res->json('meta'));
        $this->assertArrayNotHasKey('items', $res->json('data.0'));
        $this->assertArrayNotHasKey('history', $res->json('data.0'));
    }

    public function test_details_are_only_for_the_owner(): void
    {
        $id = $this->place($this->order())->json('order.order_id');

        $this->asCustomer($this->token)->getJson("/api/customer/orders/{$id}")->assertOk()->assertJsonPath('order.order_id', $id);
        $this->asCustomer($this->customerToken('9123456780'))->getJson("/api/customer/orders/{$id}")
            ->assertStatus(404)->assertJsonPath('error', 'not_found');
        $this->asCustomer($this->token)->getJson('/api/customer/orders/424242')->assertStatus(404);
    }

    public function test_cancelling_frees_the_stock_and_shows_in_the_history(): void
    {
        $id = $this->place($this->order(['items' => [['product_id' => $this->atta, 'quantity' => 3]]]))->json('order.order_id');
        $this->assertSame(0, $this->free($this->atta));

        $this->travel(1)->minutes();
        $res = $this->asCustomer($this->token)->postJson("/api/customer/orders/{$id}/cancel", ['reason' => 'Ordered by mistake'])->assertOk();

        $res->assertJsonPath('order.status', 'cancelled')
            ->assertJsonPath('order.status_label', 'Cancelled')
            ->assertJsonPath('order.can_cancel', false);
        $this->assertSame(['Cancelled', 'Order placed'], array_column($res->json('order.history'), 'label')); // newest first, store steps hidden
        $this->assertSame(['You', 'You'], array_column($res->json('order.history'), 'by'));

        $this->assertSame(3, $this->free($this->atta));
        $this->assertSame('released', DB::table('stock_reservations')->value('status'));
        $this->assertSame(1, DB::table('customer_order_events')->where('event_type', 'hold_released')->count());
    }

    public function test_only_an_ordered_order_can_be_cancelled_and_only_by_its_owner(): void
    {
        $id = $this->place($this->order())->json('order.order_id');

        $this->asCustomer($this->customerToken('9123456780'))->postJson("/api/customer/orders/{$id}/cancel")->assertStatus(404);

        $this->asCustomer($this->token)->postJson("/api/customer/orders/{$id}/cancel")->assertOk();
        $this->asCustomer($this->token)->postJson("/api/customer/orders/{$id}/cancel")
            ->assertStatus(409)->assertJsonPath('error', 'cannot_cancel');

        $confirmed = $this->place($this->order())->json('order.order_id');
        DB::table('customer_orders')->where('order_id', $confirmed)->update(['status' => 'confirmed', 'decided_by' => 1, 'decided_at' => now()]);
        $this->asCustomer($this->token)->postJson("/api/customer/orders/{$confirmed}/cancel")->assertStatus(409);
        $this->assertSame('confirmed', DB::table('customer_orders')->where('order_id', $confirmed)->value('status'));
    }

    public function test_history_says_store_or_delivery_never_a_staff_name(): void
    {
        $id = $this->place($this->order())->json('order.order_id');
        DB::table('customer_orders')->where('order_id', $id)->update(['status' => 'out_for_delivery']);
        DB::table('customer_order_events')->insert([
            ['order_id' => $id, 'event_type' => 'approved', 'actor_type' => 'user', 'actor_user_id' => 3, 'created_at' => now()->addMinute()],
            ['order_id' => $id, 'event_type' => 'note', 'actor_type' => 'user', 'actor_user_id' => 3, 'created_at' => now()->addMinutes(2)],
            ['order_id' => $id, 'event_type' => 'out_for_delivery', 'actor_type' => 'user', 'actor_user_id' => 4, 'created_at' => now()->addMinutes(3)],
        ]);

        $h = $this->asCustomer($this->token)->getJson("/api/customer/orders/{$id}")->json('order.history');
        $this->assertSame(
            [['On the way', 'Delivery'], ['Confirmed by the store', 'Store'], ['Order placed', 'You']],
            array_map(fn ($e) => [$e['label'], $e['by']], $h)
        );
    }

    public function test_a_collected_pickup_order_says_collected(): void
    {
        $id = $this->place($this->order(['fulfilment_type' => 'pickup', 'payment_method' => 'pos_instore']))->json('order.order_id');
        DB::table('customer_orders')->where('order_id', $id)->update(['status' => 'delivered', 'decided_by' => 1, 'decided_at' => now()]);

        $this->asCustomer($this->token)->getJson("/api/customer/orders/{$id}")->assertJsonPath('order.status_label', 'Collected');
    }

    public function test_orders_never_write_the_stock_ledger(): void
    {
        $before = DB::table('stock_ledger')->count();
        $id = $this->place($this->order())->json('order.order_id');
        $this->asCustomer($this->token)->postJson("/api/customer/orders/{$id}/cancel");

        $this->assertSame($before, DB::table('stock_ledger')->count());
    }
}
