<?php

namespace App\Modules\Owner\Services;

use App\Modules\Owner\Support\StockStatus;
use Illuminate\Support\Facades\DB;

/**
 * Products with their current stock, for the Owner Console. READ ONLY.
 *
 * Stock = current_stock of the newest stock_ledger row of the product (DATA_MAP.md). Which table is the long-term stock
 * source is still an open team decision; when it is made, only the "latest" CTE below changes.
 * The status rules are in Support/StockStatus (the same CASE is used in the SQL and in PHP).
 */
final class InventoryReport
{
    private const SORTS = [
        'name' => 'b.name', 'sku' => 'b.sku', 'price' => 'b.selling_price', 'stock' => 'b.current_stock', 'reorder' => 'b.reorder_level',
    ];

    /**
     * @param  array{search?:?string,category?:?string,stock_status?:?string,include_inactive?:bool,sort?:?string,dir?:?string,page?:int,per_page?:int}  $f
     */
    public function list(array $f): array
    {
        $bind = [];
        $cte = $this->cte($f, $bind);
        [$where, $bind] = $this->statusFilter($f, $bind);

        $perPage = max(1, min(100, (int) ($f['per_page'] ?? 25)));
        $page = max(1, (int) ($f['page'] ?? 1));
        $sort = self::SORTS[$f['sort'] ?? 'name'] ?? self::SORTS['name'];
        $dir = strtolower((string) ($f['dir'] ?? 'asc')) === 'desc' ? 'DESC' : 'ASC';
        $offset = ($page - 1) * $perPage;

        $count = (array) (DB::select($cte." SELECT COUNT(*) AS n FROM base b {$where}", $bind)[0] ?? ['n' => 0]);
        $rows = DB::select($cte." SELECT b.* FROM base b {$where} ORDER BY {$sort} {$dir} NULLS LAST, b.product_id LIMIT {$perPage} OFFSET {$offset}", $bind);
        $total = (int) ($count['n'] ?? 0);

        return [
            'data' => array_map(fn ($r) => $this->row((array) $r), array_values($rows)),
            'meta' => ['current_page' => $page, 'last_page' => max(1, (int) ceil($total / $perPage)), 'per_page' => $perPage, 'total' => $total],
        ];
    }

    /** How many products are in each status. Counts the same set of products the list shows. */
    public function health(bool $includeInactive = false): array
    {
        $bind = [];
        $cte = $this->cte(['include_inactive' => $includeInactive], $bind);
        $rows = DB::select($cte.' SELECT b.stock_status, COUNT(*) AS n FROM base b GROUP BY b.stock_status', $bind);

        $out = array_fill_keys(StockStatus::ALL, 0);
        foreach ($rows as $r) {
            $r = (array) $r;
            if (isset($out[$r['stock_status']])) {
                $out[$r['stock_status']] = (int) $r['n'];
            }
        }
        $out['total'] = array_sum($out);

        return $out;
    }

    private function cte(array $f, array &$bind): string
    {
        $where = [];
        if (empty($f['include_inactive'])) {
            $where[] = "LOWER(COALESCE(i.status, 'active')) = 'active'";
        }
        if (! empty($f['category'])) {
            $where[] = 'i.category = :category';
            $bind['category'] = $f['category'];
        }
        if (isset($f['search']) && trim((string) $f['search']) !== '') {
            $where[] = '(i.product_name ILIKE :search OR i.sku ILIKE :search_sku)';
            $like = '%'.addcslashes(trim((string) $f['search']), '%_\\').'%';
            $bind['search'] = $like;
            $bind['search_sku'] = $like;
        }
        $w = $where ? 'WHERE '.implode(' AND ', $where) : '';

        return "WITH latest AS (
                SELECT DISTINCT ON (l.product_id) l.product_id, l.current_stock
                FROM stock_ledger l
                ORDER BY l.product_id, l.transaction_date DESC NULLS LAST, l.ledger_id DESC
            ), base AS (
                SELECT i.product_id, i.sku, i.product_name AS name, i.category, i.brand, i.unit_of_measure,
                       i.selling_price, i.reorder_level, i.status, t.current_stock,
                       ".StockStatus::SQL_CASE." AS stock_status
                FROM item_master i
                LEFT JOIN latest t ON t.product_id = i.product_id
                {$w}
            )";
    }

    private function statusFilter(array $f, array $bind): array
    {
        $st = $f['stock_status'] ?? null;
        if ($st !== null && $st !== '' && in_array($st, StockStatus::ALL, true)) {
            $bind['stock_status'] = $st;

            return ['WHERE b.stock_status = :stock_status', $bind];
        }

        return ['', $bind];
    }

    private function row(array $r): array
    {
        return [
            'product_id' => (int) $r['product_id'], 'sku' => $r['sku'], 'name' => $r['name'], 'category' => $r['category'],
            'brand' => $r['brand'], 'unit_of_measure' => $r['unit_of_measure'],
            'selling_price' => $r['selling_price'] === null ? null : round((float) $r['selling_price'], 2),
            'reorder_level' => $r['reorder_level'] === null ? null : (int) $r['reorder_level'],
            'current_stock' => $r['current_stock'] === null ? null : (int) $r['current_stock'],
            'stock_status' => $r['stock_status'], 'status' => $r['status'],
        ];
    }
}
