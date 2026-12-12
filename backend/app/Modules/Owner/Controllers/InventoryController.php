<?php

namespace App\Modules\Owner\Controllers;

use App\Modules\Owner\Services\InventoryReport;
use App\Modules\Owner\Support\StockStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;

/** GET /api/owner/inventory and /inventory/health : read-only. */
class InventoryController extends Controller
{
    public function __construct(private readonly InventoryReport $inventory) {}

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'category' => ['nullable', 'string', 'max:100'],
            'stock_status' => ['nullable', Rule::in(StockStatus::ALL)],
            'include_inactive' => ['nullable', 'boolean'],
            'sort' => ['nullable', 'in:name,sku,price,stock,reorder'],
            'dir' => ['nullable', 'in:asc,desc'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:'.config('owner.max_per_page', 100)],
        ]);
        $f['include_inactive'] = $request->boolean('include_inactive');
        $f['per_page'] = (int) ($f['per_page'] ?? config('owner.default_per_page', 25));

        return response()->json($this->inventory->list($f));
    }

    public function health(Request $request): JsonResponse
    {
        return response()->json($this->inventory->health($request->boolean('include_inactive')));
    }
}
