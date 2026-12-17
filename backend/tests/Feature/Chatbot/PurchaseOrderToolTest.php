<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Chatbot\Tools\GetPurchaseOrders;
use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** The get_purchase_orders tool against hand-built in-memory SQLite tables. Never the shared database. */
class PurchaseOrderToolTest extends TestCase
{
    private const ITEM_KEYS = [
        'po_number', 'status', 'supplier', 'total_amount', 'order_date', 'expected_delivery', 'vendor_confirmation',
        'request_number', 'product', 'priority', 'lines', 'ordered_quantity', 'received_quantity',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::connection()->getDriverName(), 'These tests must never run on the shared database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        Schema::create('suppliers', function (Blueprint $t) {
            $t->increments('supplier_id');
            $t->string('name')->nullable();
            $t->string('city')->nullable();
            $t->string('phone')->nullable();
            $t->string('email')->nullable();
        });
        Schema::create('procurement_requests', function (Blueprint $t) {
            $t->string('id')->primary();
            $t->string('request_number');
            $t->string('product_name')->nullable();
            $t->string('priority')->default('medium');
        });
        Schema::create('purchase_orders', function (Blueprint $t) {
            $t->string('id')->primary();
            $t->string('po_number');
            $t->string('procurement_request_id')->nullable();
            $t->integer('supplier_id')->nullable();
            $t->string('status')->default('draft');
            $t->decimal('total_amount')->nullable();
            $t->date('order_date')->nullable();
            $t->date('expected_delivery')->nullable();
            $t->string('vendor_confirmation_status')->default('pending');
            $t->text('cancellation_reason')->nullable();
            $t->string('created_by')->nullable();
            $t->timestamp('created_at')->nullable();
        });
        Schema::create('po_lines', function (Blueprint $t) {
            $t->increments('id');
            $t->string('po_id');
            $t->integer('line_number');
            $t->string('item_description');
            $t->decimal('quantity');
            $t->decimal('received_quantity')->nullable();
            $t->decimal('unit_price')->nullable();
        });

             $this->insertEach('suppliers', [
            ['supplier_id' => 1, 'name' => 'Salcete FMCG', 'city' => 'Margao', 'phone' => '+91 98765 43210', 'email' => 'sales@salcete.example'],
            ['supplier_id' => 2, 'name' => 'Colva Agencies', 'city' => 'Colva'],
        ]);
        DB::table('procurement_requests')->insert(['id' => 'req-1', 'request_number' => 'PR-0001', 'product_name' => 'Maggi', 'priority' => 'high']);
        $po = fn (string $id, string $number, ?int $supplier, string $status, float $total, string $created, array $more = []) => [
            'id' => $id, 'po_number' => $number, 'supplier_id' => $supplier, 'status' => $status, 'total_amount' => $total,
            'order_date' => substr($created, 0, 10), 'created_at' => $created,
        ] + $more;
                $this->insertEach('purchase_orders', [
            $po('po-a', 'PO-2026-0001', 1, 'sent', 14016.00, '2026-11-20 10:00:00', ['procurement_request_id' => 'req-1', 'expected_delivery' => '2026-12-06', 'created_by' => 'user-1']),
            $po('po-b', 'PO-2026-0002', 2, 'pending_approval', 5000.00, '2026-11-21 10:00:00'),
            $po('po-c', 'PO-2026-0003', 1, 'pending_approval', 2500.50, '2026-11-22 10:00:00', ['cancellation_reason' => 'secret reason typed by staff']),
            $po('po-d', 'PO-2026-0004', null, 'delivered', 1000.00, '2026-11-01 10:00:00'),
            $po('po-e', 'PO-2026-0005', 2, 'partially_received', 300.00, '2026-11-23 10:00:00'),
        ]);
        DB::table('po_lines')->insert([
            ['po_id' => 'po-a', 'line_number' => 1, 'item_description' => 'Maggi 70g', 'quantity' => 96, 'received_quantity' => 0, 'unit_price' => 12.5],
            ['po_id' => 'po-a', 'line_number' => 2, 'item_description' => 'Maggi 140g', 'quantity' => 4, 'received_quantity' => null, 'unit_price' => 30],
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
        return (new GetPurchaseOrders)->run($args);
    }

    private function numbers(array $r): array
    {
        return array_column($r['items'], 'po_number');
    }

    public function test_totals_cover_every_match_and_are_worked_out_here(): void
    {
        $r = $this->lookup();

        $this->assertSame([5, 5], [$r['total'], $r['shown']]);
        $this->assertEquals(22816.5, $r['total_value']);
        $this->assertSame(['delivered' => 1, 'partially_received' => 1, 'pending_approval' => 2, 'sent' => 1], $r['by_status']);
        $this->assertSame(['PO-2026-0005', 'PO-2026-0003', 'PO-2026-0002', 'PO-2026-0001', 'PO-2026-0004'], $this->numbers($r), 'newest first');
    }

    public function test_a_purchase_order_row_has_the_agreed_facts(): void
    {
        $a = $this->lookup(['po_number' => 'PO-2026-0001'])['items'][0];

        $this->assertEquals([
            'po_number' => 'PO-2026-0001', 'status' => 'sent', 'supplier' => 'Salcete FMCG', 'total_amount' => 14016.0,
            'order_date' => '2026-11-20', 'expected_delivery' => '2026-12-06', 'vendor_confirmation' => 'pending',
            'request_number' => 'PR-0001', 'product' => 'Maggi', 'priority' => 'high',
            'lines' => 2, 'ordered_quantity' => 100.0, 'received_quantity' => 0.0,
        ], $a);
        $this->assertSame(2, $a['lines']);
    }

    public function test_a_purchase_order_without_supplier_request_or_lines_does_not_break(): void
    {
        $d = $this->lookup(['po_number' => '0004'])['items'][0];

        $this->assertSame([null, null, null, null, 0, 0.0, 0.0], [$d['supplier'], $d['request_number'], $d['product'], $d['priority'], $d['lines'], $d['ordered_quantity'], $d['received_quantity']]);
    }

    public function test_filter_by_status(): void
    {
        $r = $this->lookup(['status' => 'pending_approval']);

        $this->assertSame(['PO-2026-0003', 'PO-2026-0002'], $this->numbers($r));
        $this->assertSame([2, 2], [$r['total'], $r['shown']]);
        $this->assertEquals(7500.5, $r['total_value']);
        $this->assertSame(['pending_approval' => 2], $r['by_status']);
    }

    public function test_a_legacy_status_the_database_still_allows_works_too(): void
    {
        $this->assertSame(['PO-2026-0005'], $this->numbers($this->lookup(['status' => 'partially_received'])));
    }

    public function test_filter_by_supplier_name_ignoring_case(): void
    {
        $this->assertSame(['PO-2026-0005', 'PO-2026-0002'], $this->numbers($this->lookup(['supplier' => 'colva'])));
        $this->assertSame(['PO-2026-0003', 'PO-2026-0001'], $this->numbers($this->lookup(['supplier' => 'SALCETE'])));
    }

    public function test_one_purchase_order_gets_its_lines_and_several_do_not(): void
    {
        $one = $this->lookup(['po_number' => 'po-2026-0001']);

        $this->assertSame(2, $one['detail']['lines_shown']);
        $this->assertEquals([
            ['item' => 'Maggi 70g', 'quantity' => 96.0, 'received_quantity' => 0.0],
            ['item' => 'Maggi 140g', 'quantity' => 4.0, 'received_quantity' => 0.0],
        ], $one['detail']['lines']);
        $this->assertArrayNotHasKey('detail', $this->lookup(['po_number' => '2026']), 'five matches: no detail');
        $this->assertArrayNotHasKey('detail', $this->lookup());
    }

    public function test_the_limit_caps_what_is_shown_but_not_the_totals(): void
    {
        $r = $this->lookup(['limit' => 2]);

        $this->assertSame([2, 5], [$r['shown'], $r['total']]);
        $this->assertEquals(22816.5, $r['total_value']);
        $this->assertSame(['delivered' => 1, 'partially_received' => 1, 'pending_approval' => 2, 'sent' => 1], $r['by_status']);
    }

    public function test_nothing_found_is_a_normal_answer(): void
    {
        $this->assertSame(['total' => 0, 'shown' => 0, 'total_value' => 0.0, 'by_status' => [], 'items' => []], $this->lookup(['supplier' => 'zzz']));
    }

    public function test_wildcards_in_the_search_are_taken_literally(): void
    {
        $this->assertSame(0, $this->lookup(['po_number' => '%'])['total']);
        $this->assertSame(0, $this->lookup(['supplier' => '%'])['total']);
        $this->assertSame(0, $this->lookup(['supplier' => '_'])['total']);
    }

    public function test_only_the_agreed_fields_are_ever_returned(): void
    {
        $r = $this->lookup(['po_number' => 'PO-2026-0001']);
        $everything = json_encode($this->lookup(['limit' => 10]) + ['one' => $r]);

        foreach (array_merge($this->lookup()['items'], $r['items']) as $item) {
            $this->assertSame(self::ITEM_KEYS, array_keys($item));
        }
        foreach (['secret reason', 'cancellation', 'user-1', 'created_by', 'unit_price', '12.5', 'sales@salcete.example', '98765', 'phone', 'email', 'supplier_id', 'req-1', 'po-a'] as $secret) {
            $this->assertStringNotContainsString($secret, $everything, "{$secret} must never be sent to the AI service");
        }
    }

    public function test_it_only_reads_the_database(): void
    {
        $statements = [];
        DB::listen(function ($query) use (&$statements) {
            $statements[] = $query->sql;
        });

        foreach ([[], ['status' => 'sent'], ['supplier' => 'colva'], ['po_number' => 'PO-2026-0001'], ['limit' => 1], ['supplier' => "x'; DELETE FROM purchase_orders; --"]] as $args) {
            $this->lookup($args);
        }

        $this->assertNotEmpty($statements);
        foreach ($statements as $sql) {
            $this->assertMatchesRegularExpression('/^\s*select\b/i', $sql);
            $this->assertDoesNotMatchRegularExpression('/\b(insert|update|delete|drop|alter|truncate|create|replace)\b/i', $sql);
        }
        $this->assertSame([5, 2], [DB::table('purchase_orders')->count(), DB::table('po_lines')->count()], 'nothing was changed');
    }

    public function test_the_status_list_is_what_the_live_database_accepts(): void
    {
        $live = ['draft', 'sent', 'partially_received', 'received', 'closed', 'cancelled', 'pending_approval', 'approved', 'confirmed', 'declined', 'dispatched', 'out_for_delivery', 'delivered'];

        $offered = (new GetPurchaseOrders)->parameters()['properties']['status']['enum'];

        $this->assertEqualsCanonicalizing($live, $offered, 'purchase_orders_status_check in docs/schema/live_schema.md');
                $this->assertEqualsCanonicalizing($offered, array_values(array_unique(array_merge(PurchaseOrderStatus::ALL, PurchaseOrderStatus::LEGACY_CHECK))));
    }

    public function test_the_registry_checks_the_arguments_and_drops_unknown_ones(): void
    {
        $registry = new ToolRegistry([new GetPurchaseOrders]);

        foreach ([['status' => 'martian'], ['limit' => 0], ['limit' => 11], ['po_number' => 'PO 1; DROP TABLE x'], ['po_number' => '%'], ['supplier' => str_repeat('x', 101)]] as $args) {
            try {
                $registry->execute('get_purchase_orders', $args);
                $this->fail('should have been refused: '.json_encode($args));
            } catch (ChatbotException $e) {
                $this->assertSame('invalid_tool_args', $e->reason);
            }
        }
        $this->assertSame(1, $registry->execute('get_purchase_orders', ['status' => 'sent', 'sql' => 'DROP TABLE purchase_orders'])['total']);
        $this->assertSame(1, $registry->execute('get_purchase_orders', ['status' => 'delivered'])['total']);
    }
}
