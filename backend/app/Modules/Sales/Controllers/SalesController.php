<?php

namespace App\Modules\Sales\Controllers;

use App\Http\Controllers\Controller;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Historical sales, read from the sales_order table. READ ONLY.
 *
 * Every period is anchored on the LATEST SALE IN THE DATA, not on today's date.
 * The demo sales stop on 30 Nov 2026, so "last 30 days" counted from today would
 * be mostly empty and every figure would read low. Anchoring on the last sale
 * keeps the numbers honest, and the response says which dates it used.
 */
class SalesController extends Controller
{
    private const WEEKDAYS = [1 => 'Mon', 2 => 'Tue', 3 => 'Wed', 4 => 'Thu', 5 => 'Fri', 6 => 'Sat', 0 => 'Sun'];

    /**
     * GET /api/sales/orders?page=1&per_page=50
     * One row per order_id (a sales_order row is one product line), newest first.
     */
    public function orders(Request $request): JsonResponse
    {
        $perPage = max(1, min(200, (int) $request->query('per_page', 50)));
        $page = max(1, (int) $request->query('page', 1));

        $summary = DB::table('sales_order')->selectRaw(
            'COUNT(DISTINCT order_id) AS orders, COALESCE(SUM(tot_amt),0) AS revenue, MIN(sale_date) AS first_date, MAX(sale_date) AS last_date'
        )->first();

        $rows = DB::table('sales_order')
            ->groupBy('order_id')
            ->selectRaw('order_id, SUM(qty_sold) AS units, SUM(tot_amt) AS total, MIN(sale_date) AS sale_date, MIN(store_location) AS store, COUNT(*) AS lines')
            ->orderByRaw('MIN(sale_date) DESC, order_id DESC')
            ->offset(($page - 1) * $perPage)->limit($perPage)
            ->get();

        return response()->json([
            'summary' => [
                'orders' => (int) $summary->orders,
                'revenue' => round((float) $summary->revenue, 2),
                'first_date' => $summary->first_date ? substr((string) $summary->first_date, 0, 10) : null,
                'last_date' => $summary->last_date ? substr((string) $summary->last_date, 0, 10) : null,
            ],
            'page' => $page,
            'per_page' => $perPage,
            'orders' => $rows->map(fn ($r) => [
                'id' => (string) $r->order_id,
                'items' => (int) $r->units,
                'lines' => (int) $r->lines,
                'total' => round((float) $r->total, 2),
                'store' => $r->store,
                'date' => substr((string) $r->sale_date, 0, 16),
                'status' => 'Completed',
            ])->all(),
        ]);
    }

    /**
     * GET /api/sales/analytics?days=30   (days=0 means the whole history)
     *
     * Everything the Sales dashboard needs, in ONE request: headline figures with a
     * like-for-like comparison against the period immediately before, a daily series,
     * the best-selling products, a category split and a weekday pattern.
     */
    public function analytics(Request $request): JsonResponse
    {
        $days = max(0, min(3650, (int) $request->query('days', 30)));

        $bounds = DB::table('sales_order')->selectRaw('MIN(sale_date) AS first_date, MAX(sale_date) AS last_date')->first();
        if (! $bounds || ! $bounds->last_date) {
            return response()->json(['empty' => true, 'message' => 'There are no sales in the database yet.']);
        }

        $dataFirst = Carbon::parse($bounds->first_date)->startOfDay();
        $dataLast = Carbon::parse($bounds->last_date)->endOfDay();

        $from = $days > 0 ? $dataLast->copy()->subDays($days - 1)->startOfDay() : $dataFirst->copy();
        if ($from->lt($dataFirst)) {
            $from = $dataFirst->copy();
        }

        // The comparison period is the same number of days, immediately before this one.
        $span = $from->diffInDays($dataLast) + 1;
        $prevFrom = $from->copy()->subDays($span);

        $f = $from->toDateTimeString();
        $to = $dataLast->toDateTimeString();
        $pf = $prevFrom->toDateTimeString();

        $t = DB::table('sales_order')->whereBetween('sale_date', [$pf, $to])->selectRaw(
            'COUNT(DISTINCT order_id) FILTER (WHERE sale_date >= ?) AS cur_orders,
             COALESCE(SUM(qty_sold)  FILTER (WHERE sale_date >= ?), 0) AS cur_units,
             COALESCE(SUM(tot_amt)   FILTER (WHERE sale_date >= ?), 0) AS cur_revenue,
             COUNT(DISTINCT order_id) FILTER (WHERE sale_date <  ?) AS prev_orders,
             COALESCE(SUM(qty_sold)  FILTER (WHERE sale_date <  ?), 0) AS prev_units,
             COALESCE(SUM(tot_amt)   FILTER (WHERE sale_date <  ?), 0) AS prev_revenue',
            [$f, $f, $f, $f, $f, $f]
        )->first();

        $daily = DB::table('sales_order')->whereBetween('sale_date', [$f, $to])
            ->groupByRaw('sale_date::date')
            ->selectRaw('sale_date::date AS d, COALESCE(SUM(tot_amt),0) AS revenue, COALESCE(SUM(qty_sold),0) AS units, COUNT(DISTINCT order_id) AS orders')
            ->orderByRaw('sale_date::date')->get();

        $top = DB::table('sales_order as s')->leftJoin('item_master as im', 'im.product_id', '=', 's.product_id')
            ->whereBetween('s.sale_date', [$f, $to])
            ->groupBy('s.product_id', 'im.product_name', 'im.sku')
            ->selectRaw('s.product_id, im.product_name, im.sku, COALESCE(SUM(s.tot_amt),0) AS revenue, COALESCE(SUM(s.qty_sold),0) AS units')
            ->orderByRaw('COALESCE(SUM(s.tot_amt),0) DESC')->limit(10)->get();

        $cats = DB::table('sales_order as s')->leftJoin('item_master as im', 'im.product_id', '=', 's.product_id')
            ->whereBetween('s.sale_date', [$f, $to])
            ->groupByRaw('COALESCE(im.category, \'Uncategorised\')')
            ->selectRaw('COALESCE(im.category, \'Uncategorised\') AS category, COALESCE(SUM(s.tot_amt),0) AS revenue, COALESCE(SUM(s.qty_sold),0) AS units')
            ->orderByRaw('COALESCE(SUM(s.tot_amt),0) DESC')->get();

        $dow = DB::table('sales_order')->whereBetween('sale_date', [$f, $to])
            ->groupByRaw('EXTRACT(DOW FROM sale_date)')
            ->selectRaw('EXTRACT(DOW FROM sale_date)::int AS dow, COALESCE(SUM(tot_amt),0) AS revenue, COALESCE(SUM(qty_sold),0) AS units, COUNT(DISTINCT order_id) AS orders')
            ->get()->keyBy('dow');

        $weekday = [];
        foreach ([1, 2, 3, 4, 5, 6, 0] as $n) {
            $r = $dow->get($n);
            $weekday[] = [
                'day' => self::WEEKDAYS[$n],
                'revenue' => $r ? round((float) $r->revenue, 2) : 0.0,
                'units' => $r ? (int) $r->units : 0,
                'orders' => $r ? (int) $r->orders : 0,
            ];
        }

        $curRevenue = round((float) $t->cur_revenue, 2);
        $curOrders = (int) $t->cur_orders;

        return response()->json([
            'period' => [
                'from' => $from->toDateString(),
                'to' => $dataLast->toDateString(),
                'days' => $span,
                'compared_with' => ['from' => $prevFrom->toDateString(), 'to' => $from->copy()->subDay()->toDateString()],
                'data_first' => $dataFirst->toDateString(),
                'data_last' => $dataLast->toDateString(),
                // True when the newest sale is older than today, so the page can say so.
                'days_since_last_sale' => (int) $dataLast->copy()->startOfDay()->diffInDays(now()->startOfDay()),
            ],
            'summary' => [
                'revenue' => $curRevenue,
                'orders' => $curOrders,
                'units' => (int) $t->cur_units,
                'avg_order_value' => $curOrders > 0 ? round($curRevenue / $curOrders, 2) : 0.0,
                'previous' => [
                    'revenue' => round((float) $t->prev_revenue, 2),
                    'orders' => (int) $t->prev_orders,
                    'units' => (int) $t->prev_units,
                ],
            ],
            'daily' => $daily->map(fn ($r) => [
                'date' => substr((string) $r->d, 0, 10),
                'revenue' => round((float) $r->revenue, 2),
                'units' => (int) $r->units,
                'orders' => (int) $r->orders,
            ])->all(),
            'top_products' => $top->map(fn ($r) => [
                'product_id' => (int) $r->product_id,
                'name' => $r->product_name ?? ('Product #'.$r->product_id),
                'sku' => $r->sku,
                'revenue' => round((float) $r->revenue, 2),
                'units' => (int) $r->units,
            ])->all(),
            'categories' => $cats->map(fn ($r) => [
                'category' => $r->category,
                'revenue' => round((float) $r->revenue, 2),
                'units' => (int) $r->units,
            ])->all(),
            'weekday' => $weekday,
        ]);
    }
}