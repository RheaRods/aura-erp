<?php

namespace Tests\Feature\CustomerOrders;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** GET /api/customer/categories, /products and /products/{id}, as the contract writes them. */
class CatalogTest extends CustomerTestCase
{
    public function test_a_product_looks_exactly_like_the_contract(): void
    {
        $id = $this->product([
            'product_name' => 'Basmati rice 5 kg', 'brand' => 'India Gate', 'category' => 'Rice and grains',
            'unit_of_measure' => 'bag', 'selling_price' => 450,
        ], 3);

        $this->asCustomer()->getJson("/api/customer/products/{$id}")
            ->assertOk()
            ->assertExactJson(['product' => [
                'product_id' => $id,
                'product_name' => 'Basmati rice 5 kg',
                'brand' => 'India Gate',
                'category' => 'Rice and grains',
                'unit_of_measure' => 'bag',
                'selling_price' => '450.00',
                'availability' => 'low',
                'available_qty' => 3,
            ]]);
    }

    public function test_only_active_products_with_a_price_are_listed(): void
    {
        $this->product(['product_name' => 'Sold']);
        $inactive = $this->product(['product_name' => 'Stopped', 'status' => 'inactive']);
        $noPrice = $this->product(['product_name' => 'No price', 'selling_price' => null]);

        $res = $this->asCustomer()->getJson('/api/customer/products')->assertOk();
        $this->assertSame(['Sold'], array_column($res->json('data'), 'product_name'));
        $this->assertSame(1, $res->json('meta.total'));

        $token = $this->customerToken('9123456780');
        foreach ([$inactive, $noPrice, 99999] as $id) {
            $this->asCustomer($token)->getJson("/api/customer/products/{$id}")
                ->assertStatus(404)
                ->assertJsonPath('error', 'not_found');
        }
    }

    public function test_availability_follows_the_latest_ledger_row(): void
    {
        $none = $this->product(['product_name' => 'A never stocked'], null);
        $zero = $this->product(['product_name' => 'B sold out'], 0);
        $five = $this->product(['product_name' => 'C five left'], 5);
        $six = $this->product(['product_name' => 'D six left'], 6);
        $changed = $this->product(['product_name' => 'E was 100, now 2'], 100);
        $this->stock($changed, 2); // a later row wins

        $rows = collect($this->asCustomer()->getJson('/api/customer/products')->json('data'))->keyBy('product_id');

        $this->assertSame(['out_of_stock', null], [$rows[$none]['availability'], $rows[$none]['available_qty']]);
        $this->assertSame(['out_of_stock', null], [$rows[$zero]['availability'], $rows[$zero]['available_qty']]);
        $this->assertSame(['low', 5], [$rows[$five]['availability'], $rows[$five]['available_qty']]);
        $this->assertSame(['in_stock', null], [$rows[$six]['availability'], $rows[$six]['available_qty']]);
        $this->assertSame(['low', 2], [$rows[$changed]['availability'], $rows[$changed]['available_qty']]);
    }

    public function test_active_holds_are_taken_off_once_the_b2c1_tables_exist(): void
    {
        $id = $this->product(['product_name' => 'Rice'], 8);

        // before B2C1: nothing on hold
        $this->assertSame('in_stock', $this->asCustomer()->getJson("/api/customer/products/{$id}")->json('product.availability'));

        Schema::create('stock_reservations', function (Blueprint $t) {
            $t->increments('reservation_id');
            $t->integer('product_id');
            $t->integer('quantity');
            $t->string('status');
        });
        DB::table('stock_reservations')->insert([
            ['product_id' => $id, 'quantity' => 4, 'status' => 'active'],
            ['product_id' => $id, 'quantity' => 3, 'status' => 'released'],  // given back: not held
            ['product_id' => $id, 'quantity' => 2, 'status' => 'fulfilled'], // already sold: not held twice
        ]);

        $res = $this->asCustomer($this->customerToken('9123456780'))->getJson("/api/customer/products/{$id}");
        $this->assertSame(['low', 4], [$res->json('product.availability'), $res->json('product.available_qty')]);
    }

    public function test_more_held_than_in_stock_shows_out_of_stock_not_a_negative(): void
    {
        $id = $this->product([], 1);
        Schema::create('stock_reservations', function (Blueprint $t) {
            $t->increments('reservation_id');
            $t->integer('product_id');
            $t->integer('quantity');
            $t->string('status');
        });
        DB::table('stock_reservations')->insert(['product_id' => $id, 'quantity' => 3, 'status' => 'active']);

        $this->asCustomer()->getJson("/api/customer/products/{$id}")
            ->assertJsonPath('product.availability', 'out_of_stock')
            ->assertJsonPath('product.available_qty', null);
    }

    public function test_search_matches_name_and_brand_in_any_case(): void
    {
        $this->product(['product_name' => 'Toor dal 1 kg', 'brand' => 'Tata Sampann']);
        $this->product(['product_name' => 'Basmati rice', 'brand' => 'India Gate']);
        $this->product(['product_name' => 'Moong DAL', 'brand' => null]);
        $token = $this->customerToken();

        $names = fn (string $q) => array_column($this->asCustomer($token)->getJson('/api/customer/products?search='.urlencode($q))->json('data'), 'product_name');

        $this->assertSame(['Moong DAL', 'Toor dal 1 kg'], $names('Dal'));
        $this->assertSame(['Basmati rice'], $names('india'));
        $this->assertSame([], $names('100%'));    // % is searched for as itself, not "anything"
        $this->assertSame([], $names('_'));
    }

    public function test_category_filter_and_pages_of_20(): void
    {
        for ($i = 1; $i <= 23; $i++) {
            $this->product(['product_name' => sprintf('Dal %02d', $i), 'category' => 'Dals and pulses']);
        }
        $this->product(['product_name' => 'Ghee', 'category' => 'Oil and ghee']);
        $token = $this->customerToken();

        $page1 = $this->asCustomer($token)->getJson('/api/customer/products?category='.urlencode('Dals and pulses'))->assertOk();
        $this->assertCount(20, $page1->json('data'));
        $this->assertSame(['page' => 1, 'per_page' => 20, 'total' => 23], $page1->json('meta'));
        $this->assertSame('Dal 01', $page1->json('data.0.product_name'));

        $page2 = $this->asCustomer($token)->getJson('/api/customer/products?page=2&category='.urlencode('Dals and pulses'));
        $this->assertSame(['Dal 21', 'Dal 22', 'Dal 23'], array_column($page2->json('data'), 'product_name'));

        $this->assertSame(24, $this->asCustomer($token)->getJson('/api/customer/products')->json('meta.total'));
        $this->assertSame([], $this->asCustomer($token)->getJson('/api/customer/products?page=9')->json('data'));
    }

    public function test_a_wrong_page_gets_422_with_the_field(): void
    {
        $token = $this->customerToken();
        foreach (['0', 'abc', '5000'] as $page) {
            $this->asCustomer($token)->getJson("/api/customer/products?page={$page}")
                ->assertStatus(422)
                ->assertJsonPath('error', 'invalid')
                ->assertJsonPath('details.field', 'page');
        }
        $this->asCustomer($token)->getJson('/api/customer/products?search='.str_repeat('a', 101))
            ->assertStatus(422)
            ->assertJsonPath('details.field', 'search');
    }

    public function test_categories_count_only_sellable_products(): void
    {
        $this->product(['category' => 'Rice and grains']);
        $this->product(['category' => 'Rice and grains']);
        $this->product(['category' => 'Rice and grains', 'status' => 'inactive']);
        $this->product(['category' => 'Dals and pulses']);
        $this->product(['category' => 'Oil and ghee', 'selling_price' => null]);
        $this->product(['category' => null]);
        $this->product(['category' => '  ']);

        $this->asCustomer()->getJson('/api/customer/categories')
            ->assertOk()
            ->assertExactJson(['data' => [
                ['name' => 'Dals and pulses', 'product_count' => 1],
                ['name' => 'Rice and grains', 'product_count' => 2],
            ]]);
    }

    public function test_blank_brand_and_unit_come_back_as_null(): void
    {
        $id = $this->product(['brand' => '', 'unit_of_measure' => null, 'category' => null, 'selling_price' => '72.5']);

        $this->asCustomer()->getJson("/api/customer/products/{$id}")
            ->assertJsonPath('product.brand', null)
            ->assertJsonPath('product.unit_of_measure', null)
            ->assertJsonPath('product.category', null)
            ->assertJsonPath('product.selling_price', '72.50');
    }

    public function test_the_catalog_writes_nothing(): void
    {
        $id = $this->product([], 4);
        $before = [DB::table('item_master')->count(), DB::table('stock_ledger')->count(), DB::table('customers')->count()];
        $token = $this->customerToken();
        $before[2]++; // the token's customer

        $this->asCustomer($token)->getJson('/api/customer/products');
        $this->asCustomer($token)->getJson('/api/customer/categories');
        $this->asCustomer($token)->getJson("/api/customer/products/{$id}");

        $this->assertSame($before, [DB::table('item_master')->count(), DB::table('stock_ledger')->count(), DB::table('customers')->count()]);
    }
}
