<?php

namespace App\Modules\Forecast\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Forecast\Services\ForecastRunService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Throwable;

class ForecastController extends Controller
{
    public function __construct(private ForecastRunService $service)
    {
    }

    /** GET /api/forecast/ping : proves the module is wired and can read the tables it needs. */
    public function ping(): JsonResponse
    {
        try {
            return response()->json([
                'module' => 'forecast',
                'status' => 'ok',
                'rows' => [
                    'sales_order' => DB::table('sales_order')->count(),
                    'stock_ledger' => DB::table('stock_ledger')->count(),
                    'item_master' => DB::table('item_master')->count(),
                    'inventory_batches' => DB::table('inventory_batches')->count(),
                    'demand_forecast' => DB::table('demand_forecast')->count(),
                ],
            ]);
        } catch (Throwable $e) {
            return response()->json(['module' => 'forecast', 'status' => 'error', 'message' => $e->getMessage()], 500);
        }
    }

    /** GET /api/forecast/latest */
    public function latest(): JsonResponse
    {
        $cached = $this->service->latest();
        if ($cached === null) {
            return response()->json(['status' => 'none']);
        }
        $cached['decisions'] = $this->service->decisions($cached['as_of'] ?? null);

        return response()->json($cached);
    }

    /** POST /api/forecast/run  { lead_days?: 1..60 } */
    public function run(Request $request): JsonResponse
    {
        $d = $request->validate(['lead_days' => ['nullable', 'integer', 'min:1', 'max:60']]);
        $out = $this->service->run($d['lead_days'] ?? null);
        if ($out['http'] === 200) {
            $out['body']['decisions'] = $this->service->decisions($out['body']['as_of'] ?? null);
        }

        return response()->json($out['body'], $out['http']);
    }

    /**
     * GET /api/forecast/approvals?status=approved
     *
     * What people decided on the reorder cards. This is where approved requests
     * are kept. Procurement reads the approved ones into "From forecasting" (read only); approving itself creates no order.
     */
    public function approvals(Request $request): JsonResponse
    {
        $d = $request->validate(['status' => ['nullable', 'in:pending,approved,removed']]);
        if (! ForecastRunService::hasApprovalsTable()) {
            return response()->json(['approvals' => [], 'message' => 'Run docs/migrations/F3_apply.sql first.']);
        }

        $q = DB::table('forecast_approvals as a')
            ->join('item_master as m', 'm.product_id', '=', 'a.product_id')
            ->orderByDesc('a.decided_at')
            ->select(['a.approval_id', 'a.product_id', 'm.product_name', 'm.category', 'a.as_of', 'a.status',
                'a.quantity', 'a.suggested_quantity', 'a.decided_by', 'a.decided_at']);
        if (! empty($d['status'])) {
            $q->where('a.status', $d['status']);
        }

        return response()->json(['approvals' => $q->get()]);
    }

    /**
     * POST /api/forecast/approvals  { product_id, as_of, status, quantity, suggested?, by? }
     *
     * approved = the person agrees to order this quantity
     * pending  = quantity edited, not approved yet (also "undo approval" / "bring back")
     * removed  = the card is not wanted
     * One live row per product per forecast day, so deciding again replaces it.
     */
    public function decide(Request $request): JsonResponse
    {
        $d = $request->validate([
            'product_id' => ['required', 'integer', 'min:1'],
            'as_of' => ['required', 'date_format:Y-m-d'],
            'status' => ['required', 'in:pending,approved,removed'],
            'quantity' => ['required', 'integer', 'min:0', 'max:1000000'],
            'suggested' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'by' => ['nullable', 'string', 'max:60'],
        ]);

        if (! ForecastRunService::hasApprovalsTable()) {
            return response()->json(['message' => 'The approvals table does not exist yet. Run docs/migrations/F3_apply.sql in Supabase.'], 409);
        }
        if (! DB::table('item_master')->where('product_id', $d['product_id'])->exists()) {
            return response()->json(['message' => 'That product does not exist.'], 404);
        }

        DB::table('forecast_approvals')->upsert([[
            'product_id' => (int) $d['product_id'],
            'as_of' => $d['as_of'],
            'status' => $d['status'],
            'quantity' => (int) $d['quantity'],
            'suggested_quantity' => $d['suggested'] ?? null,
            'decided_by' => $d['by'] ?? 'manager',
            'decided_at' => now()->format('Y-m-d H:i:s'),
        ]], ['product_id', 'as_of'], ['status', 'quantity', 'suggested_quantity', 'decided_by', 'decided_at']);

        return response()->json([
            'product_id' => (int) $d['product_id'],
            'as_of' => $d['as_of'],
            'status' => $d['status'],
            'quantity' => (int) $d['quantity'],
        ]);
    }
}
