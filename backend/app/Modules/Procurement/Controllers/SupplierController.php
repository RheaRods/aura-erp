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
}
