<?php

namespace App\Modules\CustomerOrders\Controllers;

use App\Modules\CustomerOrders\Requests\ProductListRequest;
use App\Modules\CustomerOrders\Services\Catalog;
use App\Modules\CustomerOrders\Support\ApiError;
use Illuminate\Http\JsonResponse;
use Illuminate\Routing\Controller;

/** GET categories, products and one product. Read only. */
class CatalogController extends Controller
{
    public function __construct(private readonly Catalog $catalog) {}

    public function categories(): JsonResponse
    {
        return response()->json(['data' => $this->catalog->categories()]);
    }

    public function products(ProductListRequest $request): JsonResponse
    {
        $v = $request->validated();

        return response()->json($this->catalog->products(
            isset($v['search']) ? trim((string) $v['search']) : null,
            isset($v['category']) ? (string) $v['category'] : null,
            (int) ($v['page'] ?? 1),
        ));
    }

    public function product(int $productId): JsonResponse
    {
        $product = $this->catalog->product($productId);

        if ($product === null) {
            return ApiError::make(404, 'not_found', 'This product is not sold here any more.');
        }

        return response()->json(['product' => $product]);
    }
}
