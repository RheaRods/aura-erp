<?php

namespace Tests\Feature\CustomerOrders;

use App\Modules\Auth\Models\AppUser;
use App\Modules\CustomerOrders\Models\Customer;
use Illuminate\Support\Facades\Route;

/** Only a customer token opens /api/customer, and a customer token opens nothing else. */
class CustomerAccessTest extends CustomerTestCase
{
    private const URLS = ['/api/customer/categories', '/api/customer/products', '/api/customer/products/1'];

    public function test_nobody_signed_in_gets_401_in_the_contract_shape(): void
    {
        foreach (self::URLS as $url) {
            $this->getJson($url)
                ->assertStatus(401)
                ->assertExactJson(['error' => 'signed_out', 'message' => 'Please sign in again.']);
        }
    }

    public function test_a_made_up_token_gets_401(): void
    {
        foreach (self::URLS as $url) {
            $this->withHeader('Authorization', 'Bearer 1|not-a-real-token')->getJson($url)->assertStatus(401);
        }
    }

    public function test_an_expired_customer_token_gets_401(): void
    {
        $customer = Customer::query()->create(['phone' => '9876543210', 'otp_verified' => true]);
        $token = $customer->createToken('aura-customer-app', ['*'], now()->subMinute())->plainTextToken;

        $this->asCustomer($token)->getJson('/api/customer/categories')->assertStatus(401);
    }

    public function test_a_staff_token_is_refused_on_customer_routes(): void
    {
        $user = AppUser::query()->forceCreate(['name' => 'Mona', 'email' => 'mona@example.com', 'role' => 'manager']);
        $token = $user->createToken('aura-test')->plainTextToken;

        foreach (self::URLS as $url) {
            $this->withHeader('Authorization', 'Bearer '.$token)->getJson($url)->assertStatus(401);
        }
    }

    public function test_a_customer_token_is_refused_on_staff_routes(): void
    {
        $token = $this->customerToken();

        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/auth/me')->assertStatus(401);
        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/owner/inventory')->assertStatus(401);
    }

    public function test_a_customer_token_gets_in(): void
    {
        $this->asCustomer()->getJson('/api/customer/categories')->assertOk();
    }

    public function test_every_catalog_route_is_read_only_and_needs_a_customer(): void
    {
        $checked = 0;
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/customer/') || str_starts_with($route->uri(), 'api/customer/auth/') || $route->uri() === 'api/customer/me' || str_starts_with($route->uri(), 'api/customer/orders')) {
                continue;
            }
            $this->assertSame(['GET', 'HEAD'], $route->methods(), $route->uri());
            $this->assertContains('customer', $route->gatherMiddleware(), $route->uri());
            $checked++;
        }
        $this->assertSame(3, $checked);
    }

    public function test_only_the_two_sign_in_steps_are_open(): void
    {
        $open = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (str_starts_with($route->uri(), 'api/customer/') && ! in_array('customer', $route->gatherMiddleware(), true)) {
                $open[] = $route->uri();
            }
        }
        sort($open);
        $this->assertSame(['api/customer/auth/request-otp', 'api/customer/auth/verify-otp'], $open);
    }
}
