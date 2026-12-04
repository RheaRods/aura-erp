<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Typing in a new supplier. In-memory SQLite only. */
class AddSupplierTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::connection()->getDriverName(), 'These tests must never run on the shared database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        Schema::create('suppliers', function (Blueprint $t) {
            $t->increments('supplier_id');
            foreach (['name', 'phone', 'email', 'address', 'city', 'website', 'source'] as $column) {
                $t->string($column)->nullable();
            }
            $t->decimal('rating')->nullable();
            $t->boolean('is_previous_supplier')->nullable();
            $t->timestamp('created_at')->nullable();
        });
        Schema::create('audit_log', function (Blueprint $t) {
            $t->string('id')->nullable();
            foreach (['user_id', 'action', 'entity_type', 'entity_id', 'old_values', 'new_values'] as $column) {
                $t->text($column)->nullable();
            }
            $t->timestamps();
        });
        DB::table('suppliers')->insert(['name' => 'Colva Agencies', 'phone' => '+91 98765 43210', 'email' => 'orders@colva.example', 'source' => 'discovered']);

        config(['procurement.access_code' => null, 'procurement.acting_user' => ['id' => '11111111-1111-4111-8111-111111111111', 'role' => 'buyer']]);
        $this->app->instance(ActingUser::class, ActingUser::fromConfig());
    }

    public function test_a_new_supplier_is_saved_as_our_own(): void
    {
        $this->postJson('/api/procurement/suppliers', ['name' => ' Margao Sweets ', 'phone' => '0832 271 1234', 'email' => '', 'city' => 'Margao', 'source' => 'discovered'])
            ->assertCreated()
            ->assertJsonPath('supplier.name', 'Margao Sweets')
            ->assertJsonPath('supplier.ordered_before', false);

        $row = DB::table('suppliers')->where('name', 'Margao Sweets')->first();
        $this->assertSame(['existing', 'Margao', null], [$row->source, $row->city, $row->email]);
        $this->assertSame('SUPPLIER_ADDED', DB::table('audit_log')->value('action'));
    }

    public static function refused(): array
    {
        return [
            'no name' => [['phone' => '9000000000'], 'name'],
            'no way to reach them' => [['name' => 'New'], 'phone'],
            'not a phone number' => [['name' => 'New', 'phone' => 'call me'], 'phone'],
            'not an email' => [['name' => 'New', 'email' => 'abc'], 'email'],
            'same name' => [['name' => 'colva agencies', 'phone' => '9000000000'], 'name'],
            'same email' => [['name' => 'New', 'email' => 'Orders@Colva.example'], 'email'],
            'same phone, written differently' => [['name' => 'New', 'phone' => '98765-43210'], 'phone'],
        ];
    }

    #[DataProvider('refused')]
    public function test_wrong_or_double_suppliers_are_refused(array $data, string $field): void
    {
        $this->postJson('/api/procurement/suppliers', $data)->assertUnprocessable()->assertJsonValidationErrors($field);

        $this->assertSame(1, DB::table('suppliers')->count());
    }
}
