<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Chatbot\Tools\GetSuppliers;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** The get_suppliers tool against hand-built in-memory SQLite tables. Never the shared database. */
class SupplierToolTest extends TestCase
{
    private const ITEM_KEYS = ['name', 'city', 'rating', 'ordered_before', 'deliveries', 'on_time_pct', 'quality_issue_pct', 'avg_delay_days', 'last_delivery'];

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
        Schema::create('supplier_order_history', function (Blueprint $t) {
            $t->increments('history_id');
            $t->integer('supplier_id');
            $t->date('order_date')->nullable();
            $t->date('actual_delivery_date')->nullable();
            $t->integer('delay_days')->nullable();
            $t->boolean('on_time')->nullable();
            $t->boolean('quality_issue')->nullable();
        });
        Schema::create('purchase_orders', function (Blueprint $t) {
            $t->string('id')->primary();
            $t->integer('supplier_id')->nullable();
            $t->string('status');
        });

        $this->insertEach('suppliers', [
            ['supplier_id' => 1, 'name' => 'Colva Agencies', 'city' => 'Colva', 'source' => 'discovered', 'rating' => 4.2,
                'phone' => '+91 98765 43210', 'email' => 'orders@colva.example', 'address' => '12 Beach Road', 'website' => 'https://colva.example',
                'latitude' => 15.28, 'longitude' => 73.91],
            ['supplier_id' => 2, 'name' => 'Salcete FMCG', 'city' => 'Margao', 'source' => 'existing'],
            ['supplier_id' => 3, 'name' => 'Navelim Traders', 'city' => 'Navelim', 'source' => 'existing'],
            ['supplier_id' => 4, 'name' => 'Verna Wholesale', 'city' => 'Verna', 'source' => 'existing'],
        ]);
        // Colva: 4 deliveries, 2 on time, 1 quality issue, delays 3, 0, -1, 2 (average 1.0)
        DB::table('supplier_order_history')->insert([
            ['supplier_id' => 1, 'order_date' => '2026-10-01', 'actual_delivery_date' => '2026-10-05', 'delay_days' => 3, 'on_time' => false, 'quality_issue' => false],
            ['supplier_id' => 1, 'order_date' => '2026-10-10', 'actual_delivery_date' => '2026-10-10', 'delay_days' => 0, 'on_time' => true, 'quality_issue' => true],
            ['supplier_id' => 1, 'order_date' => '2026-11-01', 'actual_delivery_date' => '2026-10-31', 'delay_days' => -1, 'on_time' => true, 'quality_issue' => false],
            ['supplier_id' => 1, 'order_date' => '2026-11-15', 'actual_delivery_date' => '2026-11-20', 'delay_days' => 2, 'on_time' => false, 'quality_issue' => false],
        ]);
        DB::table('purchase_orders')->insert([
            ['id' => 'po-1', 'supplier_id' => 3, 'status' => 'confirmed'], // really bought from: counts as ordered
            ['id' => 'po-2', 'supplier_id' => 4, 'status' => 'draft'],     // only a draft: does not
        ]);
    }

        /** Insert rows one at a time, so rows may have different columns. */
    private function insertEach(string $table, array $rows): void
    {
        foreach ($rows as $row) {
            DB::table($table)->insert($row);
        }
    }
    private function lookup(array $args = []): array
    {
        return (new GetSuppliers)->run($args);
    }

    public function test_it_lists_suppliers_with_their_performance_worked_out_here(): void
    {
        $r = $this->lookup();

        $this->assertSame([4, 4], [$r['total'], $r['shown']]);
        $this->assertSame(['Colva Agencies', 'Navelim Traders', 'Salcete FMCG', 'Verna Wholesale'], array_column($r['items'], 'name'));
        $this->assertEquals([
            'name' => 'Colva Agencies', 'city' => 'Colva', 'rating' => 4.2, 'ordered_before' => true, 'deliveries' => 4,
            'on_time_pct' => 50, 'quality_issue_pct' => 25, 'avg_delay_days' => 1.0, 'last_delivery' => '2026-11-20',
        ], $r['items'][0]);
        $this->assertSame([4, 50, 25], [$r['items'][0]['deliveries'], $r['items'][0]['on_time_pct'], $r['items'][0]['quality_issue_pct']]);
    }

    public function test_ordered_before_follows_the_suppliers_page(): void
    {
        $byName = array_column($this->lookup()['items'], 'ordered_before', 'name');

        $this->assertSame(['Colva Agencies' => true, 'Navelim Traders' => true, 'Salcete FMCG' => false, 'Verna Wholesale' => false], $byName);
    }

    public function test_a_supplier_with_no_deliveries_has_no_percentages(): void
    {
        $salcete = $this->lookup(['search' => 'Salcete'])['items'][0];

        $this->assertSame([0, null, null, null, null], [$salcete['deliveries'], $salcete['on_time_pct'], $salcete['quality_issue_pct'], $salcete['avg_delay_days'], $salcete['last_delivery']]);
    }

    public function test_groups_and_totals(): void
    {
        $this->assertSame(['all' => 4, 'own' => 3, 'discovered' => 1, 'ordered' => 2], $this->lookup()['groups']);

        $ordered = $this->lookup(['group' => 'ordered']);
        $this->assertSame(2, $ordered['total']);
        $this->assertSame(['Colva Agencies', 'Navelim Traders'], array_column($ordered['items'], 'name'));
        $this->assertSame(3, $this->lookup(['group' => 'own'])['total']);
        $this->assertSame(['Colva Agencies'], array_column($this->lookup(['group' => 'discovered'])['items'], 'name'));
    }

    public function test_search_matches_name_or_city_ignoring_case(): void
    {
        $this->assertSame(['Colva Agencies'], array_column($this->lookup(['search' => 'colva'])['items'], 'name'));
        $this->assertSame(['Salcete FMCG'], array_column($this->lookup(['search' => 'MARGAO'])['items'], 'name'));
        $this->assertSame(4, $this->lookup(['search' => 'a'])['total']);
        $this->assertSame(['all' => 1, 'own' => 0, 'discovered' => 1, 'ordered' => 1], $this->lookup(['search' => 'colva'])['groups']);
    }

    public function test_wildcards_in_the_search_are_taken_literally(): void
    {
        $this->assertSame(0, $this->lookup(['search' => '%'])['total']);
        $this->assertSame(0, $this->lookup(['search' => '_'])['total']);
    }

    public function test_the_limit_caps_what_is_shown_but_not_the_totals(): void
    {
        foreach (range(1, 6) as $i) {
            DB::table('suppliers')->insert(['name' => "Extra {$i}", 'source' => 'existing']);
        }

        $this->assertSame([2, 10], [$this->lookup(['limit' => 2])['shown'], $this->lookup(['limit' => 2])['total']]);
        $this->assertSame(5, $this->lookup()['shown'], 'default limit is 5');
        $this->assertSame(10, $this->lookup(['limit' => 10])['shown']);
    }

    public function test_one_supplier_gets_its_last_deliveries_and_several_do_not(): void
    {
        $one = $this->lookup(['search' => 'Colva']);

        $this->assertCount(4, $one['detail']['recent_deliveries']);
        $this->assertSame(['order_date' => '2026-11-15', 'delay_days' => 2, 'on_time' => false, 'quality_issue' => false], $one['detail']['recent_deliveries'][0], 'newest first');
        $this->assertArrayNotHasKey('detail', $this->lookup());
    }

    public function test_missing_delivery_values_do_not_break_the_numbers(): void
    {
        DB::table('suppliers')->insert(['supplier_id' => 9, 'name' => 'Quiet Co', 'source' => 'existing']);
        DB::table('supplier_order_history')->insert([['supplier_id' => 9], ['supplier_id' => 9]]);

        $quiet = $this->lookup(['search' => 'Quiet'])['items'][0];

        $this->assertSame([2, 0, 0, null, null], [$quiet['deliveries'], $quiet['on_time_pct'], $quiet['quality_issue_pct'], $quiet['avg_delay_days'], $quiet['last_delivery']]);
    }

    public function test_nothing_found_is_a_normal_answer(): void
    {
        $this->assertSame(['total' => 0, 'shown' => 0, 'groups' => ['all' => 0, 'own' => 0, 'discovered' => 0, 'ordered' => 0], 'items' => []], $this->lookup(['search' => 'zzz']));
    }

    public function test_only_the_agreed_fields_are_ever_returned(): void
    {
        $r = $this->lookup(['search' => 'Colva']);
        $json = json_encode($r);

        $this->assertSame(['total', 'shown', 'groups', 'items', 'detail'], array_keys($r));
        foreach ($r['items'] as $item) {
            $this->assertSame(self::ITEM_KEYS, array_keys($item));
        }
        foreach (['orders@colva.example', '98765', 'Beach Road', 'colva.example', 'latitude', 'longitude', 'supplier_id', 'phone', 'email', 'address', 'website', 'unit_price'] as $secret) {
            $this->assertStringNotContainsString($secret, $json, "{$secret} must never be sent to the AI service");
        }
    }

    public function test_it_only_reads_the_database(): void
    {
        $statements = [];
        DB::listen(function ($query) use (&$statements) {
            $statements[] = $query->sql;
        });

        foreach ([[], ['search' => 'Colva'], ['group' => 'ordered'], ['group' => 'own', 'limit' => 2], ['search' => 'zzz'], ['search' => "x'; DROP TABLE suppliers; --"]] as $args) {
            $this->lookup($args);
        }

        $this->assertNotEmpty($statements);
        foreach ($statements as $sql) {
            $this->assertMatchesRegularExpression('/^\s*select\b/i', $sql);
            $this->assertDoesNotMatchRegularExpression('/\b(insert|update|delete|drop|alter|truncate|create|replace)\b/i', $sql);
        }
        $this->assertSame(4, DB::table('suppliers')->count(), 'nothing was changed');
    }

    public function test_the_registry_checks_the_arguments_and_drops_unknown_ones(): void
    {
        $registry = new ToolRegistry([new GetSuppliers]);

        foreach ([['limit' => 99], ['limit' => 0], ['group' => 'everyone'], ['search' => str_repeat('x', 101)], ['limit' => 'many']] as $args) {
            try {
                $registry->execute('get_suppliers', $args);
                $this->fail('should have been refused: '.json_encode($args));
            } catch (ChatbotException $e) {
                $this->assertSame('invalid_tool_args', $e->reason);
            }
        }
        $this->assertSame(1, $registry->execute('get_suppliers', ['search' => 'Colva', 'sql' => 'DROP TABLE suppliers'])['total']);
    }
}
