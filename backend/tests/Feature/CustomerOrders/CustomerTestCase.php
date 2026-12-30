<?php

namespace Tests\Feature\CustomerOrders;

use App\Modules\CustomerOrders\Models\Customer;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Builds, in the test's own in-memory SQLite, copies of the live tables the
 * B2C module reads (columns as in docs/schema/live_schema.md). Never the
 * shared database.
 */
abstract class CustomerTestCase extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('item_master', function (Blueprint $t) {
            $t->increments('product_id');
            $t->string('sku')->unique();
            $t->string('barcode')->nullable();
            $t->string('product_name');
            $t->string('category')->nullable();
            $t->string('brand')->nullable();
            $t->string('unit_of_measure')->nullable();
            $t->decimal('selling_price', 12, 2)->nullable();
            $t->integer('reorder_level')->nullable();
            $t->string('status')->nullable()->default('active');
            $t->timestamp('created_at')->nullable();
        });

        Schema::create('stock_ledger', function (Blueprint $t) {
            $t->increments('ledger_id');
            $t->integer('product_id');
            $t->string('transaction_type');
            $t->integer('qty');
            $t->integer('current_stock');
            $t->string('batch_number')->nullable();
            $t->timestamp('transaction_date')->nullable();
            $t->integer('reference_id')->nullable();
            $t->text('remarks')->nullable();
        });

        Schema::create('customers', function (Blueprint $t) {
            $t->increments('customer_id');
            $t->string('phone')->unique();
            $t->boolean('otp_verified')->nullable()->default(false);
            $t->string('name')->nullable();
            $t->text('address')->nullable();
            $t->timestamp('created_at')->nullable();
        });

        Schema::create('users', function (Blueprint $t) {
            $t->increments('user_id');
            $t->string('name');
            $t->string('email');
            $t->string('password_hash')->nullable();
            $t->string('role');
            $t->timestamp('created_at')->nullable();
        });

        Schema::create('personal_access_tokens', function (Blueprint $t) {
            $t->id();
            $t->morphs('tokenable');
            $t->text('name');
            $t->string('token', 64)->unique();
            $t->text('abilities')->nullable();
            $t->timestamp('last_used_at')->nullable();
            $t->timestamp('expires_at')->nullable();
            $t->timestamps();
        });
    }

    protected function product(array $attrs = [], ?int $stock = 10): int
    {
        static $n = 0;
        $n++;
        $id = DB::table('item_master')->insertGetId(array_merge([
            'sku' => 'SKU-'.$n,
            'product_name' => 'Product '.$n,
            'category' => 'Rice and grains',
            'brand' => 'Brand',
            'unit_of_measure' => 'bag',
            'selling_price' => '100.00',
            'status' => 'active',
        ], $attrs), 'product_id');

        if ($stock !== null) {
            $this->stock($id, $stock);
        }

        return $id;
    }

    protected function stock(int $productId, int $currentStock): void
    {
        DB::table('stock_ledger')->insert([
            'product_id' => $productId,
            'transaction_type' => 'RESTOCK',
            'qty' => $currentStock,
            'current_stock' => $currentStock,
        ]);
    }

    /** A signed-in customer: a real token through the customer guard. */
    protected function customerToken(string $phone = '9876543210'): string
    {
        $customer = Customer::query()->create(['phone' => $phone, 'otp_verified' => true]);

        return $customer->createToken('aura-customer-app', ['*'], now()->addDays(30))->plainTextToken;
    }

    protected function asCustomer(?string $token = null): static
    {
        // A real app sends each request on its own; in a test the guard would remember the last customer.
        $this->app['auth']->forgetGuards();

        return $this->withHeader('Authorization', 'Bearer '.($token ?? $this->customerToken()));
    }

    /** The four B2C1 tables (the columns the module uses), as if the DB owner had run B2C1. */
    protected function createOrderTables(): void
    {
        Schema::create('customer_orders', function (Blueprint $t) {
            $t->increments('order_id');
            $t->integer('customer_id');
            $t->string('client_ref')->unique();
            $t->string('status')->default('ordered');
            $t->string('fulfilment_type')->default('delivery');
            $t->string('payment_method');
            $t->string('payment_status')->default('pending');
            $t->timestamp('paid_at')->nullable();
            $t->integer('payment_collected_by')->nullable();
            $t->string('contact_name', 120)->nullable();
            $t->string('contact_phone', 20);
            $t->text('delivery_address')->nullable();
            $t->decimal('total_amount', 12, 2);
            $t->text('customer_note')->nullable();
            $t->integer('decided_by')->nullable();
            $t->timestamp('decided_at')->nullable();
            $t->text('reject_reason')->nullable();
            $t->integer('delivery_user_id')->nullable();
            $t->text('delivery_note')->nullable();
            $t->timestamp('created_at')->nullable();
            $t->timestamp('updated_at')->nullable();
        });
        Schema::create('customer_order_items', function (Blueprint $t) {
            $t->increments('order_item_id');
            $t->integer('order_id');
            $t->integer('product_id');
            $t->string('product_name');
            $t->string('unit_of_measure', 50)->nullable();
            $t->decimal('unit_price', 12, 2);
            $t->integer('quantity');
            $t->decimal('line_total', 12, 2);
            $t->timestamp('created_at')->nullable();
            $t->unique(['order_id', 'product_id']);
        });
        Schema::create('stock_reservations', function (Blueprint $t) {
            $t->increments('reservation_id');
            $t->integer('order_id');
            $t->integer('order_item_id')->unique();
            $t->integer('product_id');
            $t->integer('quantity');
            $t->string('status')->default('active');
            $t->timestamp('released_at')->nullable();
            $t->text('release_reason')->nullable();
            $t->integer('fulfilled_ledger_id')->nullable()->unique();
            $t->timestamp('fulfilled_at')->nullable();
            $t->timestamp('created_at')->nullable();
            $t->timestamp('updated_at')->nullable();
        });
        Schema::create('customer_order_events', function (Blueprint $t) {
            $t->bigIncrements('event_id');
            $t->integer('order_id');
            $t->string('event_type');
            $t->string('from_status')->nullable();
            $t->string('to_status')->nullable();
            $t->string('actor_type');
            $t->integer('actor_customer_id')->nullable();
            $t->integer('actor_user_id')->nullable();
            $t->text('note')->nullable();
            $t->timestamp('created_at')->nullable();
        });
    }
}
