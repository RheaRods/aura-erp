<?php

namespace Tests\Feature\CustomerOrders;

use App\Modules\CustomerOrders\Models\Customer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Phone + 6-digit code, then "me". The code here is the tests' own; the real
 * test code is never written down (it is told in person).
 */
class CustomerSignInTest extends CustomerTestCase
{
    private const CODE = '246810';

    protected function setUp(): void
    {
        parent::setUp();
        config(['customer_orders.test_otp' => self::CODE]);
        RateLimiter::clear('b2c-otp-request:9876543210');
        RateLimiter::clear('b2c-otp-verify:9876543210');
    }

    private function verify(string $phone = '9876543210', string $otp = self::CODE): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/customer/auth/verify-otp', ['phone' => $phone, 'otp' => $otp, 'device_name' => 'aura-customer-app']);
    }

    public function test_request_otp_says_sent_and_writes_nothing(): void
    {
        $this->postJson('/api/customer/auth/request-otp', ['phone' => '9876543210'])
            ->assertOk()
            ->assertExactJson(['sent' => true]);

        $this->assertSame(0, DB::table('customers')->count());
    }

    public function test_a_wrong_phone_gets_422_on_the_phone_field(): void
    {
        foreach (['', '12345', '+919876543210', '98765 43210', '5876543210', '98765432101'] as $phone) {
            $this->postJson('/api/customer/auth/request-otp', ['phone' => $phone])
                ->assertStatus(422)
                ->assertJsonPath('error', 'invalid')
                ->assertJsonPath('details.field', 'phone');
        }
    }

    public function test_a_wrong_code_gets_422_wrong_code_and_signs_nobody_in(): void
    {
        $this->verify(otp: '111111')
            ->assertStatus(422)
            ->assertJsonPath('error', 'wrong_code')
            ->assertJsonPath('details.field', 'otp');
        $this->verify(otp: '12ab')->assertStatus(422)->assertJsonPath('details.field', 'otp');

        $this->assertSame(0, DB::table('customers')->count());
        $this->assertSame(0, DB::table('personal_access_tokens')->count());
    }

    public function test_the_first_sign_in_makes_the_customer_and_says_is_new(): void
    {
        $res = $this->verify()->assertOk();

        $res->assertJsonPath('is_new', true)
            ->assertJsonPath('customer.phone', '9876543210')
            ->assertJsonPath('customer.name', null)
            ->assertJsonPath('customer.address', null);
        $this->assertSame(['token', 'customer', 'is_new'], array_keys($res->json()));
        $this->assertSame(['customer_id', 'phone', 'name', 'address'], array_keys($res->json('customer')));

        $row = DB::table('customers')->first();
        $this->assertTrue((bool) $row->otp_verified);

        $token = DB::table('personal_access_tokens')->first();
        $this->assertSame(Customer::class, $token->tokenable_type);
        $this->assertSame('aura-customer-app', $token->name);
        $days = now()->diffInDays(\Illuminate\Support\Carbon::parse($token->expires_at));
        $this->assertTrue($days > 29 && $days <= 30, "token lasts 30 days, got {$days}");
    }

    public function test_signing_in_again_finds_the_same_customer(): void
    {
        $first = $this->verify()->json('customer.customer_id');
        Customer::query()->whereKey($first)->update(['name' => 'Asha', 'address' => 'Panaji']);

        $again = $this->verify()->assertOk();
        $again->assertJsonPath('is_new', false)
            ->assertJsonPath('customer.customer_id', $first)
            ->assertJsonPath('customer.name', 'Asha');
        $this->assertSame(1, DB::table('customers')->count());
    }

    public function test_an_existing_customer_row_is_marked_verified(): void
    {
        DB::table('customers')->insert(['phone' => '9876543210', 'otp_verified' => false, 'name' => 'Old']);

        $this->verify()->assertOk()->assertJsonPath('is_new', false)->assertJsonPath('customer.name', 'Old');
        $this->assertTrue((bool) DB::table('customers')->value('otp_verified'));
    }

    public function test_the_token_opens_me_and_the_shop(): void
    {
        $token = $this->verify()->json('token');

        $this->withHeader('Authorization', "Bearer {$token}")->getJson('/api/customer/me')
            ->assertOk()
            ->assertJsonPath('customer.phone', '9876543210');
        $this->withHeader('Authorization', "Bearer {$token}")->getJson('/api/customer/categories')->assertOk();
    }

    public function test_sign_in_is_off_without_a_test_code_and_in_production(): void
    {
        config(['customer_orders.test_otp' => null]);
        $this->postJson('/api/customer/auth/request-otp', ['phone' => '9876543210'])
            ->assertStatus(503)->assertJsonPath('error', 'sign_in_unavailable');
        $this->verify()->assertStatus(503);

        config(['customer_orders.test_otp' => '12345']); // not 6 digits: off too
        $this->verify(otp: '123450')->assertStatus(503);

        config(['customer_orders.test_otp' => self::CODE]);
        $this->app['env'] = 'production';
        $this->verify()->assertStatus(503);
        $this->assertSame(0, DB::table('customers')->count());
    }

    public function test_five_tries_a_minute_per_phone_then_429(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->verify(otp: '000000')->assertStatus(422);
        }
        $this->verify()->assertStatus(429)->assertJsonPath('error', 'too_many_tries');
        $this->verify(phone: '9123456780')->assertOk(); // another number is not blocked

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/customer/auth/request-otp', ['phone' => '9876543210'])->assertOk();
        }
        $this->postJson('/api/customer/auth/request-otp', ['phone' => '9876543210'])->assertStatus(429);
    }

    public function test_logout_ends_only_this_phones_sign_in(): void
    {
        $phoneA = $this->verify()->json('token');
        $phoneB = $this->verify()->json('token');

        $this->withHeader('Authorization', "Bearer {$phoneA}")->postJson('/api/customer/auth/logout')->assertNoContent();

        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$phoneA}")->getJson('/api/customer/me')->assertStatus(401);
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$phoneB}")->getJson('/api/customer/me')->assertOk();
    }

    public function test_patch_me_saves_name_and_address_tidied(): void
    {
        $token = $this->verify()->json('token');

        $this->withHeader('Authorization', "Bearer {$token}")
            ->patchJson('/api/customer/me', ['name' => '  Asha   Naik ', 'address' => "Flat 4,\n Sea View, Panaji"])
            ->assertOk()
            ->assertJsonPath('customer.name', 'Asha Naik')
            ->assertJsonPath('customer.address', 'Flat 4, Sea View, Panaji');

        // only the field sent changes
        $this->withHeader('Authorization', "Bearer {$token}")
            ->patchJson('/api/customer/me', ['address' => 'House 9, Margao'])
            ->assertJsonPath('customer.name', 'Asha Naik')
            ->assertJsonPath('customer.address', 'House 9, Margao');
    }

    public function test_patch_me_refuses_blank_fields_and_never_changes_the_phone(): void
    {
        $token = $this->verify()->json('token');
        $auth = ['Authorization' => "Bearer {$token}"];

        $this->withHeaders($auth)->patchJson('/api/customer/me', ['name' => '  '])
            ->assertStatus(422)->assertJsonPath('details.field', 'name');
        $this->withHeaders($auth)->patchJson('/api/customer/me', ['address' => 'Goa'])
            ->assertStatus(422)->assertJsonPath('details.field', 'address');

        $this->withHeaders($auth)->patchJson('/api/customer/me', ['phone' => '9000000000', 'name' => 'Asha'])->assertOk();
        $this->assertSame('9876543210', DB::table('customers')->value('phone'));
    }

    public function test_me_and_logout_need_a_customer(): void
    {
        $this->getJson('/api/customer/me')->assertStatus(401)->assertJsonPath('error', 'signed_out');
        $this->patchJson('/api/customer/me', ['name' => 'X'])->assertStatus(401);
        $this->postJson('/api/customer/auth/logout')->assertStatus(401);
    }
}
