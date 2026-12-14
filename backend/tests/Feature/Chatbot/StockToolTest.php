<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Chatbot\Contracts\StockSource;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Chatbot\Support\OwnerStockSource;
use App\Modules\Chatbot\Tools\GetStock;
use Tests\TestCase;

/** The get_stock tool against a fake stock source: no database at all, so never the shared one. */
class StockToolTest extends TestCase
{
    /** A stock source that remembers what it was asked and answers from a fixed list. */
    private function source(array $rows, ?array &$asked = null): StockSource
    {
        $asked = [];

        return new class($rows, $asked) implements StockSource
        {
            public function __construct(private array $rows, private array &$asked) {}

            public function list(array $filters): array
            {
                $this->asked = $filters;
                $rows = array_values(array_filter($this->rows, fn ($r) => empty($filters['stock_status']) || $r['stock_status'] === $filters['stock_status']));

                return ['data' => array_slice($rows, 0, $filters['per_page']), 'meta' => ['total' => count($rows)]];
            }

            public function health(): array
            {
                return ['in_stock' => 3, 'low' => 2, 'out' => 1, 'unknown' => 0, 'total' => 6];
            }
        };
    }

    private function row(string $name, ?int $stock, ?int $reorder, string $status): array
    {
        return [
            'product_id' => 99, 'sku' => 'SKU-'.strtoupper(substr($name, 0, 3)), 'name' => $name, 'category' => 'Grocery', 'brand' => 'Secret Brand',
            'unit_of_measure' => 'pack', 'selling_price' => 123.45, 'reorder_level' => $reorder, 'current_stock' => $stock,
            'stock_status' => $status, 'status' => 'active',
        ];
    }

    private function rows(): array
    {
        return [
            $this->row('Basmati Rice', 0, 20, 'out'),
            $this->row('Toor Dal', 4, 15, 'low'),
            $this->row('Sunflower Oil', 9, 10, 'low'),
            $this->row('Tea Powder', 50, 10, 'in_stock'),
        ];
    }

    public function test_low_stock_is_listed_with_counts_and_no_prices_or_ids(): void
    {
        $tool = new GetStock($this->source($this->rows(), $asked));

        $out = $tool->run(['stock_status' => 'low']);

        $this->assertSame(['in_stock' => 3, 'low' => 2, 'out' => 1, 'unknown' => 0, 'total' => 6], $out['counts']);
        $this->assertSame(2, $out['total']);
        $this->assertSame(2, $out['shown']);
        $this->assertSame(['Toor Dal', 'Sunflower Oil'], array_column($out['items'], 'name'));
        $this->assertSame(['name', 'sku', 'category', 'unit', 'current_stock', 'reorder_level', 'stock_status'], array_keys($out['items'][0]));
        $this->assertStringNotContainsString('123.45', json_encode($out));
        $this->assertStringNotContainsString('Secret Brand', json_encode($out));
        $this->assertSame('low', $asked['stock_status']);
        $this->assertSame('stock', $asked['sort'], 'with a status filter the emptiest products come first');
    }

    public function test_a_name_search_is_passed_on_and_listed_by_name(): void
    {
        $tool = new GetStock($this->source($this->rows(), $asked));

        $tool->run(['search' => '  rice  ', 'limit' => 5]);

        $this->assertSame('rice', $asked['search']);
        $this->assertSame(5, $asked['per_page']);
        $this->assertSame('name', $asked['sort']);
        $this->assertArrayNotHasKey('stock_status', $asked);
    }

    public function test_the_limit_defaults_and_total_can_be_larger_than_shown(): void
    {
        $many = array_map(fn ($i) => $this->row("Item $i", 1, 5, 'low'), range(1, 30));
        $tool = new GetStock($this->source($many, $asked));

        $out = $tool->run([]);

        $this->assertSame(10, $asked['per_page']);
        $this->assertSame(30, $out['total']);
        $this->assertSame(10, $out['shown']);
    }

    public function test_nothing_found_is_an_empty_list_not_an_error(): void
    {
        $tool = new GetStock($this->source([], $asked));

        $out = $tool->run(['search' => 'unicorn']);

        $this->assertSame(0, $out['total']);
        $this->assertSame([], $out['items']);
    }

    public function test_it_suggests_the_inventory_page_and_is_open_to_managers(): void
    {
        $tool = new GetStock($this->source([]));
        $registry = new ToolRegistry([$tool]);

        $this->assertSame(['inventory'], $tool->actions([], []));
        $this->assertSame(['get_stock'], array_column($registry->describe('manager'), 'name'));
    }

    public function test_the_registry_refuses_bad_arguments_and_drops_unknown_ones(): void
    {
        $registry = new ToolRegistry([new GetStock($this->source($this->rows()))]);

        $out = $registry->execute('get_stock', ['stock_status' => 'low', 'raw_sql' => 'drop table item_master']);
        $this->assertSame(2, $out['total']);

        $this->expectException(ChatbotException::class);
        $registry->execute('get_stock', ['stock_status' => 'broken']);
    }

    public function test_it_is_registered_for_the_assistant_and_bound_to_the_owner_stock_rules(): void
    {
        $this->assertContains('get_stock', ToolRegistry::fromConfig()->names());
        $this->assertInstanceOf(OwnerStockSource::class, app(StockSource::class));
    }
}
