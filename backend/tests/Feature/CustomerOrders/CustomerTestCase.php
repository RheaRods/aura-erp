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
        return $this->withHeader('Authorization', 'Bearer '.($token ?? $this->customerToken()));
    }
}
