<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Controllers\SupplierController;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Our own suppliers, the discovered ones, and who we bought from before. In-memory SQLite only. */
class SupplierGroupsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::connection()->getDriverName(), 'These tests must never run on the shared database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        Schema::create('suppliers', function (Blueprint $t) {
            $t->integer('supplier_id');
            $t->string('name');
            $t->string('city')->nullable();
            $t->decimal('rating')->nullable();
            $t->string('source');
            $t->boolean('is_previous_supplier')->nullable();
        });
        Schema::create('supplier_order_history', function (Blueprint $t) {
            $t->integer('history_id');
            $t->integer('supplier_id');
            $t->boolean('on_time')->nullable();
        });
        Schema::create('purchase_orders', function (Blueprint $t) {
            $t->string('id');
            $t->integer('supplier_id');
            $t->string('status');
        });

        $add = fn (int $id, string $name, string $source, ?bool $previous) => DB::table('suppliers')->insert(
            ['supplier_id' => $id, 'name' => $name, 'source' => $source, 'is_previous_supplier' => $previous]);
        $add(1, 'Own, flagged', 'existing', true);
        $add(2, 'Own, never ordered', 'existing', false);
        $add(3, 'Found, has history', 'discovered', false);
        $add(4, 'Found, said yes', 'discovered', null);
        $add(5, 'Found, said no', 'discovered', false);
        DB::table('supplier_order_history')->insert([
            ['history_id' => 1, 'supplier_id' => 3, 'on_time' => true],
            ['history_id' => 2, 'supplier_id' => 3, 'on_time' => false],
        ]);
        DB::table('purchase_orders')->insert([
            ['id' => 'a', 'supplier_id' => 4, 'status' => 'confirmed'],
            ['id' => 'b', 'supplier_id' => 5, 'status' => 'declined'],
        ]);
    }

    private function list(array $query = []): array
    {
        return app(SupplierController::class)->index(Request::create('/', 'GET', $query))->getData(true);
    }

    public static function supplierGroups(): array
    {
        return [
            'everyone' => [null, [1, 2, 3, 4, 5]],
            'our own' => ['own', [1, 2]],
            'found by discovery' => ['discovered', [3, 4, 5]],
            'ordered before, even if the flag was never set' => ['ordered', [1, 3, 4]],
        ];
    }

    #[DataProvider('supplierGroups')]
    public function test_suppliers_are_kept_in_groups(?string $group, array $ids): void
    {
        $res = $this->list(array_filter(['group' => $group]));

        $this->assertEqualsCanonicalizing($ids, array_column($res['data'], 'supplier_id'));
        $this->assertSame(count($ids), $res['meta']['total']);
        $this->assertSame(['all' => 5, 'own' => 2, 'discovered' => 3, 'ordered' => 3], $res['meta']['groups']);
    }

    public function test_each_supplier_says_if_and_how_well_they_delivered(): void
    {
        $rows = array_column($this->list()['data'], null, 'supplier_id');
        ksort($rows);

        $this->assertEquals([2, 1], [$rows[3]['past_orders'], $rows[3]['on_time_orders']]);
        $this->assertSame([1 => true, 2 => false, 3 => true, 4 => true, 5 => false], array_map(fn ($r) => $r['ordered_before'], $rows));
    }
}
