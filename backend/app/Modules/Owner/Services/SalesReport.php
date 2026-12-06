<?php

namespace App\Modules\Owner\Services;

use App\Modules\Owner\Support\DateRange;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Sales figures for the Owner Console. READ ONLY: every statement here is a SELECT on sales_order / item_master.
 *
 * What a row of sales_order is (DATA_MAP.md): ONE SOLD LINE (order_id, product_id, qty_sold, unit_price, tot_amt,
 * sale_date). It has no customer, no channel, no status and no cost, so these reports never split POS from B2C and
 * never show profit or margin.
 *
 *   revenue = SUM(tot_amt), falling back to qty_sold * unit_price on a line where tot_amt is empty
 *   orders  = COUNT(DISTINCT order_id)      (not the number of lines)
 *   average order value = revenue / orders  (null when there are no orders)
 *
 * Every query starts from the same one-row CTE "p" holding the two dates, so each named parameter appears once.
 */
final class SalesReport
{
    private const AMOUNT = 'COALESCE(s.tot_amt, s.qty_sold * s.unit_price)';

    private const PARAMS = 'WITH p AS (SELECT CAST(:from AS date) AS d1, CAST(:to AS date) AS d2)';

    private const IN_RANGE = 's.sale_date >= p.d1 AND s.sale_date < p.d2 + 1';

    public const BASIS = 'revenue = sum(tot_amt) (qty_sold x unit_price where tot_amt is empty); orders = count(distinct order_id)';

    /** Totals for the period, plus the same figures for the period of equal length just before it. */
    public function summary(DateRange $range): array
    {
        return $this->totals($range) + ['basis' => self::BASIS, 'previous' => $this->totals($range->previous())];
    }

    /**
     * One point per day / week / month with no gaps (a quiet day is a point with 0). Weeks start on Monday. For week
     * and month the first point can start before "from"; only sales inside the period are counted in it.
     */
    public function trend(DateRange $range, string $interval): array
    {
        $unit = $this->unit($interval);
        $rows = DB::select(self::PARAMS."
            , b AS (
                SELECT generate_series(date_trunc('{$unit}', CAST(p.d1 AS timestamp)), date_trunc('{$unit}', CAST(p.d2 AS timestamp)), INTERVAL '1 {$unit}') AS bucket
                FROM p
            ), x AS (
                SELECT date_trunc('{$unit}', s.sale_date) AS bucket,
                       SUM(".self::AMOUNT.') AS revenue,
                       COUNT(DISTINCT s.order_id) AS orders,
                       SUM(s.qty_sold) AS units
                FROM sales_order s CROSS JOIN p
                WHERE '.self::IN_RANGE."
                GROUP BY 1
            )
            SELECT to_char(b.bucket, 'YYYY-MM-DD') AS date,
                   COALESCE(x.revenue, 0) AS revenue, COALESCE(x.orders, 0) AS orders, COALESCE(x.units, 0) AS units
            FROM b LEFT JOIN x ON x.bucket = b.bucket
            ORDER BY b.bucket", $this->bind($range));

        return [
            'from' => $range->fromDate(), 'to' => $range->toDate(), 'interval' => $unit,
            'points' => array_map(fn ($r) => [
                'date' => $r['date'], 'revenue' => $this->money($r['revenue']), 'orders' => (int) $r['orders'], 'units' => (int) $r['units'],
            ], $this->arrays($rows)),
        ];
    }

    /** Best sellers of the period, by revenue (default) or by units. */
    public function topProducts(DateRange $range, int $limit = 10, string $orderBy = 'revenue'): array
    {
        $limit = max(1, min(50, $limit));
        $order = $orderBy === 'units' ? 'units DESC, revenue DESC' : 'revenue DESC, units DESC';
        $rows = DB::select(self::PARAMS.'
            SELECT i.product_id, i.sku, i.product_name AS name, i.category,
                   SUM(s.qty_sold) AS units, SUM('.self::AMOUNT.') AS revenue
            FROM sales_order s
            JOIN item_master i ON i.product_id = s.product_id
            CROSS JOIN p
            WHERE '.self::IN_RANGE."
            GROUP BY i.product_id, i.sku, i.product_name, i.category
            ORDER BY {$order}, i.product_name
            LIMIT {$limit}", $this->bind($range));

        return [
            'from' => $range->fromDate(), 'to' => $range->toDate(), 'order_by' => $orderBy === 'units' ? 'units' : 'revenue',
            'items' => array_map(fn ($r) => [
                'product_id' => (int) $r['product_id'], 'sku' => $r['sku'], 'name' => $r['name'], 'category' => $r['category'],
                'units' => (int) $r['units'], 'revenue' => $this->money($r['revenue']),
            ], $this->arrays($rows)),
        ];
    }

    /**
     * Revenue per product category. A product with no category is NOT hidden: its revenue is reported as
     * unmapped_revenue so the categories plus the unmapped amount always add up to the summary's revenue.
     */
    public function byCategory(DateRange $range): array
    {
        $rows = DB::select(self::PARAMS.'
            SELECT NULLIF(BTRIM(i.category), \'\') AS category,
                   SUM(s.qty_sold) AS units, SUM('.self::AMOUNT.') AS revenue, COUNT(DISTINCT s.order_id) AS orders
            FROM sales_order s
            JOIN item_master i ON i.product_id = s.product_id
            CROSS JOIN p
            WHERE '.self::IN_RANGE.'
            GROUP BY 1
            ORDER BY revenue DESC', $this->bind($range));

        $items = [];
        $unmapped = 0.0;
        foreach ($this->arrays($rows) as $r) {
            if ($r['category'] === null) {
                $unmapped += $this->money($r['revenue']);

                continue;
            }
            $items[] = ['category' => $r['category'], 'revenue' => $this->money($r['revenue']), 'units' => (int) $r['units'], 'orders' => (int) $r['orders']];
        }

        return ['from' => $range->fromDate(), 'to' => $range->toDate(), 'items' => $items, 'unmapped_revenue' => round($unmapped, 2)];
    }

    private function totals(DateRange $range): array
    {
        $rows = DB::select(self::PARAMS.'
            SELECT COALESCE(SUM('.self::AMOUNT.'), 0) AS revenue,
                   COUNT(DISTINCT s.order_id) AS orders,
                   COALESCE(SUM(s.qty_sold), 0) AS units
            FROM sales_order s CROSS JOIN p
            WHERE '.self::IN_RANGE, $this->bind($range));
        $row = $this->arrays($rows)[0] ?? ['revenue' => 0, 'orders' => 0, 'units' => 0];
        $revenue = $this->money($row['revenue']);
        $orders = (int) $row['orders'];

        return [
            'from' => $range->fromDate(), 'to' => $range->toDate(),
            'revenue' => $revenue, 'orders' => $orders, 'units' => (int) $row['units'],
            'average_order_value' => $orders > 0 ? round($revenue / $orders, 2) : null,
        ];
    }

    private function unit(string $interval): string
    {
        if (! in_array($interval, ['day', 'week', 'month'], true)) {
            throw new InvalidArgumentException('interval must be day, week or month.');
        }

        return $interval;
    }

    private function bind(DateRange $range): array
    {
        return ['from' => $range->fromDate(), 'to' => $range->toDate()];
    }

    private function money(mixed $v): float
    {
        return round((float) $v, 2);
    }

    /** @return list<array<string, mixed>> */
    private function arrays(array $rows): array
    {
        return array_map(fn ($r) => (array) $r, array_values($rows));
    }
}
