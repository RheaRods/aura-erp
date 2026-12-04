<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ItemMaster;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** GET /api/procurement/products: item_master lookup for product dropdowns (read-only). */
class ProductController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $v = $request->validate(['search' => ['nullable', 'string', 'max:100']]);

        $products = ItemMaster::query()
            ->select(['product_id', 'sku', 'product_name', 'category', 'brand', 'unit_of_measure', 'selling_price', 'reorder_level'])
            ->where(fn ($q) => $q->whereNull('status')->orWhere('status', 'active'))
            ->when($v['search'] ?? null, function ($q, $search) {
                $term = '%'.addcslashes($search, '%_\\').'%';
                $q->where(fn ($w) => $w->where('product_name', 'ilike', $term)->orWhere('sku', 'ilike', $term));
            })
            ->orderBy('product_name')
            ->limit(200)
            ->get();

        return response()->json(['data' => $products]);
    }
}
