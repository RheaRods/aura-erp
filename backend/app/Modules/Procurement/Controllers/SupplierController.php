<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\Supplier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** GET /api/procurement/suppliers: read-only, paginated list from `suppliers`. */
class SupplierController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:'.config('procurement.suppliers.per_page_max', 100)],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $query = Supplier::query()
            ->select(['supplier_id', 'name', 'city', 'rating', 'source', 'is_previous_supplier'])
            ->orderBy('name')
            ->orderBy('supplier_id');

        if (! empty($validated['search'])) {
            $term = '%'.addcslashes($validated['search'], '%_\\').'%';
            $query->where(fn ($q) => $q->where('name', 'ilike', $term)->orWhere('city', 'ilike', $term));
        }

        $page = $query->paginate($validated['per_page'] ?? config('procurement.suppliers.per_page_default', 25));

        return response()->json([
            'data' => $page->items(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    /** GET /api/procurement/suppliers/{supplier}: read-only detail + supplier_order_history. */
    public function show(Supplier $supplier): JsonResponse
    {
        $history = $supplier->orderHistory()
            ->with('product:product_id,product_name,unit_of_measure')
            ->orderByDesc('order_date')->orderByDesc('history_id')
            ->limit(100)
            ->get();

        $all = $supplier->orderHistory();
        $count = (clone $all)->count();
        $summary = [
            'deliveries' => $count,
            'on_time_pct' => $count ? (int) round((clone $all)->where('on_time', true)->count() / $count * 100) : null,
            'quality_issue_pct' => $count ? (int) round((clone $all)->where('quality_issue', true)->count() / $count * 100) : null,
            'avg_delay_days' => $count ? round((float) (clone $all)->avg('delay_days'), 1) : null,
            'last_delivery' => (clone $all)->max('actual_delivery_date'),
        ];

        $products = $supplier->products()
            ->with('product:product_id,product_name,unit_of_measure')
            ->orderBy('quoted_price')
            ->get(['id', 'supplier_id', 'product_id', 'product_name_raw', 'quoted_price', 'product_match_score', 'fetched_at']);

        return response()->json([
            'supplier' => $supplier->only(['supplier_id', 'name', 'phone', 'email', 'address', 'city', 'latitude', 'longitude', 'website', 'source', 'rating', 'is_previous_supplier', 'created_at']),
            'summary' => $summary,
            'products' => $products,
            'history' => $history,
        ]);
    }
}
