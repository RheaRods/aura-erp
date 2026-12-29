<?php

namespace App\Modules\CustomerOrders\Services;

use App\Modules\CustomerOrders\Support\Money;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Products and categories for the customer app. Reads item_master only
 * (plus stock through StockAvailability). Writes nothing.
 *
 * Listed: status = 'active' and a selling price. A product without a price
 * cannot be ordered, so the app never sees it.
 */
class Catalog
{
    public function __construct(private readonly StockAvailability $stock) {}

    /** @return list<array{name: string, product_count: int}> */
    public function categories(): array
    {
        return $this->sellable()
            ->whereNotNull('category')
            ->whereRaw("trim(category) <> ''")
            ->groupBy('category')
            ->orderBy('category')
            ->selectRaw('category as name, count(*) as product_count')
            ->get()
            ->map(fn ($r) => ['name' => (string) $r->name, 'product_count' => (int) $r->product_count])
            ->all();
    }

    /**
     * @return array{data: list<array>, meta: array{page: int, per_page: int, total: int}}
     */
    public function products(?string $search, ?string $category, int $page): array
    {
        $perPage = (int) config('customer_orders.per_page', 20);

        $q = $this->sellable();

        if ($search !== null && $search !== '') {
            // Matches the name and the brand, upper or lower case. % and _ typed
            // by the customer are searched for as themselves.
            $like = '%'.addcslashes(mb_strtolower($search), '\\%_').'%';
            $q->where(function (Builder $w) use ($like) {
                $w->whereRaw("lower(product_name) like ? escape '\\'", [$like])
                    ->orWhereRaw("lower(coalesce(brand, '')) like ? escape '\\'", [$like]);
            });
        }

        if ($category !== null && $category !== '') {
            $q->where('category', $category);
        }

        $total = (clone $q)->count();

        $rows = $q->orderBy('product_name')
            ->orderBy('product_id')
            ->offset(($page - 1) * $perPage)
            ->limit($perPage)
            ->get($this->columns());

        return [
            'data' => $this->present($rows->all()),
            'meta' => ['page' => $page, 'per_page' => $perPage, 'total' => $total],
        ];
    }

    public function product(int $productId): ?array
    {
        $row = $this->sellable()->where('product_id', $productId)->first($this->columns());

        return $row === null ? null : $this->present([$row])[0];
    }

    private function sellable(): Builder
    {
        return DB::table('item_master')
            ->where('status', 'active')
            ->whereNotNull('selling_price');
    }

    private function columns(): array
    {
        return ['product_id', 'product_name', 'brand', 'category', 'unit_of_measure', 'selling_price'];
    }

    /** @param  list<object>  $rows */
    private function present(array $rows): array
    {
        $free = $this->stock->freeFor(array_map(fn ($r) => (int) $r->product_id, $rows));
        $lowAt = (int) config('customer_orders.low_stock_at', 5);

        return array_map(function ($r) use ($free, $lowAt) {
            $n = $free[(int) $r->product_id] ?? 0;
            $availability = $n <= 0 ? 'out_of_stock' : ($n <= $lowAt ? 'low' : 'in_stock');

            return [
                'product_id' => (int) $r->product_id,
                'product_name' => (string) $r->product_name,
                'brand' => self::blankToNull($r->brand),
                'category' => self::blankToNull($r->category),
                'unit_of_measure' => self::blankToNull($r->unit_of_measure),
                'selling_price' => Money::format($r->selling_price),
                'availability' => $availability,
                // a number only when low, as the contract says; otherwise null
                'available_qty' => $availability === 'low' ? $n : null,
            ];
        }, $rows);
    }

    private static function blankToNull(mixed $v): ?string
    {
        $s = $v === null ? '' : trim((string) $v);

        return $s === '' ? null : $s;
    }
}
