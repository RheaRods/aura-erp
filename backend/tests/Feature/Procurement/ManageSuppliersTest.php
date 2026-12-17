<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Adding, correcting and deleting a supplier by hand. In-memory SQLite only. */
class ManageSuppliersTest extends TestCase
{
    /** Every table with a foreign key to suppliers in the live database. */
    private const LINKED = [
        'invoices', 'supplier_order_history', 'supplier_products', 'inventory_batches', 'procurement_requests', 'purchase_orders',
        'vendor_quotes', 'vendor_ai_scores', 'procurement_shortlists', 'po_dispatch_attempts', 'vendor_responses',
        'vendor_discovery_candidates',
    ];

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
            $t->decimal('latitude')->nullable();
            $t->decimal('longitude')->nullable();
            $t->decimal('rating')->nullable();
            $t->boolean('is_previous_supplier')->nullable();
            $t->timestamp('created_at')->nullable();
        });
        foreach (self::LINKED as $table) {
            Schema::create($table, fn (Blueprint $t) => $t->integer('supplier_id')->nullable());
        }
        Schema::create('audit_log', function (Blueprint $t) {
            $t->string('id')->nullable();
            foreach (['user_id', 'action', 'entity_type', 'entity_id', 'old_values', 'new_values'] as $column) {
                $t->text($column)->nullable();
            }
            $t->timestamps();
        });
        DB::table('suppliers')->insert(['name' => 'Colva Agencies', 'phone' => '+91 98765 43210', 'email' => 'orders@colva.example', 'source' => 'discovered']);

        config(['procurement.access_code' => null]);
        $this->actAs('manager');
    }

    private function actAs(string $role): void
    {
        config(['procurement.acting_user' => ['id' => '11111111-1111-4111-8111-111111111111', 'role' => $role]]);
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

    public function test_details_can_be_corrected_without_clashing_with_itself(): void
    {
        DB::table('suppliers')->update(['city' => 'Colva', 'latitude' => 15.2, 'longitude' => 73.9, 'rating' => 4.5]);

        $this->patchJson('/api/procurement/suppliers/1', ['name' => 'Colva Agencies', 'phone' => '9876543210', 'email' => 'new@colva.example', 'city' => 'Colva'])
            ->assertOk()->assertJsonPath('supplier.email', 'new@colva.example');

        $row = DB::table('suppliers')->first();
        $this->assertEquals(['discovered', 4.5, 15.2], [$row->source, $row->rating, $row->latitude], 'The rest stays as it was.');
        $log = DB::table('audit_log')->first();
        $this->assertSame('SUPPLIER_UPDATED', $log->action);
        $this->assertEquals(['phone' => '+91 98765 43210', 'email' => 'orders@colva.example'], json_decode($log->old_values, true));

        $this->patchJson('/api/procurement/suppliers/1', ['name' => 'Colva Agencies', 'phone' => '9876543210', 'city' => 'Margao'])->assertOk();
        $this->assertNull(DB::table('suppliers')->value('latitude'), 'The old place on the map no longer fits.');
    }

    public function test_it_cannot_take_the_name_of_another_supplier(): void
    {
        DB::table('suppliers')->insert(['name' => 'Second', 'phone' => '9000000000', 'source' => 'existing']);

        $this->patchJson('/api/procurement/suppliers/2', ['name' => 'Colva agencies', 'phone' => '9000000000'])->assertJsonValidationErrors('name');
    }

    public function test_an_unused_supplier_can_be_deleted(): void
    {
        $this->deleteJson('/api/procurement/suppliers/1')->assertOk();

        $this->assertSame(0, DB::table('suppliers')->count());
        $this->assertStringContainsString('Colva Agencies', DB::table('audit_log')->where('action', 'SUPPLIER_DELETED')->value('old_values'));
        $this->deleteJson('/api/procurement/suppliers/1')->assertNotFound();
    }

    public function test_a_supplier_that_anything_refers_to_stays(): void
    {
        foreach (self::LINKED as $table) {
            DB::table($table)->insert(['supplier_id' => 1]);
            $this->deleteJson('/api/procurement/suppliers/1')->assertUnprocessable();
            DB::table($table)->delete();
        }
        $this->assertSame(1, DB::table('suppliers')->count());
    }

    public function test_only_a_manager_edits_or_deletes(): void
    {
        $this->actAs('buyer');

        $this->patchJson('/api/procurement/suppliers/1', ['name' => 'Colva Agencies', 'email' => 'me@evil.example'])->assertForbidden();
        $this->deleteJson('/api/procurement/suppliers/1')->assertForbidden();
        $this->assertSame('orders@colva.example', DB::table('suppliers')->value('email'));
    }
}
