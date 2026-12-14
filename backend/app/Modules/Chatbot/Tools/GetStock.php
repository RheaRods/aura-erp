<?php

namespace App\Modules\Chatbot\Tools;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\StockSource;
use App\Modules\Chatbot\Contracts\SuggestsActions;
use Illuminate\Validation\Rule;

/**
 * READ-ONLY: how much stock there is, which items are low or out, and how many items are in each state.
 *
 * Stock is the newest stock_ledger figure of an active product, compared with its reorder level (see the Owner
 * module's StockStatus): "out" = 0 or less, "low" = above 0 but at or below the reorder level, "unknown" = no stock
 * figure was ever recorded (never guessed as empty). Counts are worked out here: the AI service never calculates.
 *
 * Sent to the AI service, and nothing else: product name, SKU, category, unit, stock, reorder level and status, plus
 * the counts per status. NEVER sent: prices, ids, brands.
 */
final class GetStock implements ChatTool, SuggestsActions
{
    private const STATUSES = ['low', 'out', 'in_stock', 'unknown'];

    private const DEFAULT_LIMIT = 10;

    private const MAX_LIMIT = 20;

    public function __construct(private readonly StockSource $stock) {}

    public function name(): string
    {
        return 'get_stock';
    }

    public function description(): string
    {
        return 'Look up stock: how many units of a product we have, which products are low on stock (at or below their reorder level) '
            .'or out of stock, and how many products are in each state. Can search by part of a product name or SKU and filter by '
            .'status (low, out, in_stock, unknown = no stock figure recorded). Always includes the counts for all active products. '
            .'Does not show prices, sales or suppliers.';
    }

    public function parameters(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'search' => ['type' => 'string', 'description' => 'Part of a product name or SKU. Leave out to list products of any name.'],
                'stock_status' => ['type' => 'string', 'enum' => self::STATUSES, 'description' => 'low = running low; out = none left; in_stock = healthy; unknown = no stock figure recorded.'],
                'limit' => ['type' => 'integer', 'minimum' => 1, 'maximum' => self::MAX_LIMIT, 'description' => 'How many products to return (default '.self::DEFAULT_LIMIT.').'],
            ],
        ];
    }

    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:100'],
            'stock_status' => ['nullable', Rule::in(self::STATUSES)],
            'limit' => ['nullable', 'integer', 'between:1,'.self::MAX_LIMIT],
        ];
    }

    public function run(array $args): array
    {
        $search = trim((string) ($args['search'] ?? ''));
        $status = $args['stock_status'] ?? null;
        $limit = (int) ($args['limit'] ?? self::DEFAULT_LIMIT);

        $filters = ['per_page' => $limit, 'sort' => 'stock', 'dir' => 'asc'];
        if ($search !== '') {
            $filters['search'] = $search;
        }
        if ($status !== null) {
            $filters['stock_status'] = $status;
        }
        // Without a status filter the list reads best by name; with one, the emptiest products come first.
        if ($status === null) {
            $filters['sort'] = 'name';
        }

        $page = $this->stock->list($filters);
        $items = array_map(fn (array $r) => [
            'name' => $r['name'],
            'sku' => $r['sku'],
            'category' => $r['category'],
            'unit' => $r['unit_of_measure'],
            'current_stock' => $r['current_stock'],
            'reorder_level' => $r['reorder_level'],
            'stock_status' => $r['stock_status'],
        ], array_values($page['data']));

        return [
            'counts' => $this->stock->health(),
            'total' => (int) $page['meta']['total'],
            'shown' => count($items),
            'items' => $items,
        ];
    }

    public function actions(array $args, array $data): array
    {
        return ['inventory'];
    }
}
