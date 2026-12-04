<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Requests\StoreSupplierRequest;
use App\Modules\Procurement\Services\SupplierWriter;
use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** GET /api/procurement/suppliers: paginated list from `suppliers`. */
class SupplierController extends Controller
{
    /** own = our suppliers, discovered = found by the discovery module, ordered = bought from before (either kind). */
    private const GROUPS = ['own', 'discovered', 'ordered'];

    /** Orders the supplier said yes to. */
    private const ORDERED = [
        PurchaseOrderStatus::CONFIRMED, PurchaseOrderStatus::DISPATCHED,
        PurchaseOrderStatus::OUT_FOR_DELIVERY, PurchaseOrderStatus::DELIVERED, PurchaseOrderStatus::CLOSED,
    ];

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:'.config('procurement.suppliers.per_page_max', 100)],
            'page' => ['nullable', 'integer', 'min:1'],
            'group' => ['nullable', Rule::in(self::GROUPS)],
        ]);

        $query = Supplier::query();

        if (! empty($validated['search'])) {
            $term = '%'.addcslashes($validated['search'], '%_\\').'%';
            $query->where(fn ($q) => $q->where('name', 'ilike', $term)->orWhere('city', 'ilike', $term));
        }

        $counts = ['all' => (clone $query)->count()];
        foreach (self::GROUPS as $group) {
            $counts[$group] = self::inGroup(clone $query, $group)->count();
        }
        if (! empty($validated['group'])) {
            self::inGroup($query, $validated['group']);
        }

        $page = $query
            ->select(['supplier_id', 'name', 'city', 'rating', 'source', 'is_previous_supplier'])
            ->withCount(['orderHistory as past_orders', 'orderHistory as on_time_orders' => fn ($q) => $q->where('on_time', true)])
            ->withExists(['purchaseOrders as has_order' => fn ($q) => $q->whereIn('status', self::ORDERED)])
            ->orderBy('name')
            ->orderBy('supplier_id')
            ->paginate($validated['per_page'] ?? config('procurement.suppliers.per_page_default', 25));

        return response()->json([
            'data' => $page->getCollection()->map(fn (Supplier $s) => [
                ...$s->only(['supplier_id', 'name', 'city', 'rating', 'source', 'past_orders', 'on_time_orders']),
                'ordered_before' => $s->is_previous_supplier || $s->past_orders > 0 || $s->has_order,
            ])->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'groups' => $counts,
            ],
        ]);
    }

    /** POST /api/procurement/suppliers: answers with the same shape as a row of the list. */
    public function store(StoreSupplierRequest $request, SupplierWriter $writer): JsonResponse
    {
        $supplier = $writer->insertByHand($request->validated());

        return response()->json(['supplier' => [
            ...$supplier->only(['supplier_id', 'name', 'city', 'rating', 'source']),
            'past_orders' => 0,
            'on_time_orders' => 0,
            'ordered_before' => false,
        ]], 201);
    }

    /** PATCH /api/procurement/suppliers/{supplier}: name and contact details. */
    public function update(StoreSupplierRequest $request, Supplier $supplier, SupplierWriter $writer): JsonResponse
    {
        $writer->update($supplier, $request->validated());

        return response()->json(['supplier' => $supplier->fresh()->only(['supplier_id', 'name', 'phone', 'email', 'city', 'address'])]);
    }

    /** DELETE /api/procurement/suppliers/{supplier}: refused when anything refers to it. */
    public function destroy(Supplier $supplier, SupplierWriter $writer): JsonResponse
    {
        $writer->delete($supplier);

        return response()->json(['deleted' => true]);
    }

    private static function inGroup(Builder $query, string $group): Builder
    {
        return match ($group) {
            'own' => $query->where('source', '!=', 'discovered'),
            'discovered' => $query->where('source', 'discovered'),
            // The flag belongs to another module and can lag behind, so our own records count too.
            'ordered' => $query->where(fn ($q) => $q->where('is_previous_supplier', true)
                ->orWhereHas('orderHistory')
                ->orWhereHas('purchaseOrders', fn ($po) => $po->whereIn('status', self::ORDERED))),
        };
    }

    /** GET /api/procurement/suppliers/{supplier}: detail + supplier_order_history. */
    public function show(Supplier $supplier, SupplierWriter $writer): JsonResponse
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
            'used_in' => $writer->usedIn($supplier->supplier_id), // empty = may be deleted
            'summary' => $summary,
            'products' => $products,
            'history' => $history,
        ]);
    }
}
