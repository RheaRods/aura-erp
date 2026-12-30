<?php

namespace Tests\Feature\CustomerOrders;

/** Before the DB owner runs B2C1: orders answer 503, everything else works. */
class OrdersNotSetUpTest extends CustomerTestCase
{
    public function test_every_order_call_answers_orders_not_set_up(): void
    {
        $token = $this->customerToken();
        $calls = [['POST', '/api/customer/orders'], ['GET', '/api/customer/orders'], ['GET', '/api/customer/orders/1'], ['POST', '/api/customer/orders/1/cancel']];

        foreach ($calls as [$method, $url]) {
            $this->asCustomer($token)->json($method, $url, ['items' => []])
                ->assertStatus(503)
                ->assertExactJson(['error' => 'orders_not_set_up', 'message' => 'Ordering opens soon.']);
        }

        $this->asCustomer($token)->getJson('/api/customer/products')->assertOk();
        $this->asCustomer($token)->getJson('/api/customer/me')->assertOk();
    }

    public function test_signed_out_is_still_401_first(): void
    {
        $this->getJson('/api/customer/orders')->assertStatus(401);
    }
}
