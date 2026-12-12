<?php

namespace App\Modules\Owner\Controllers;

use App\Modules\Owner\Services\SalesReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

/** GET /api/owner/sales/... : read-only. See OWNER_API_CONTRACT.md for the response shapes. */
class SalesController extends Controller
{
    use Concerns;

    public function __construct(private readonly SalesReport $sales) {}

    public function summary(Request $request): JsonResponse
    {
        return response()->json($this->sales->summary($this->range($request)));
    }

    public function trend(Request $request): JsonResponse
    {
        $d = $request->validate(['interval' => ['nullable', 'in:day,week,month']]);

        return response()->json($this->sales->trend($this->range($request), $d['interval'] ?? 'day'));
    }

    public function topProducts(Request $request): JsonResponse
    {
        $d = $request->validate(['limit' => ['nullable', 'integer', 'min:1', 'max:50'], 'order_by' => ['nullable', 'in:revenue,units']]);

        return response()->json($this->sales->topProducts($this->range($request), (int) ($d['limit'] ?? 10), $d['order_by'] ?? 'revenue'));
    }

    public function byCategory(Request $request): JsonResponse
    {
        return response()->json($this->sales->byCategory($this->range($request)));
    }
}
