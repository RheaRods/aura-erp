<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\VendorResponse;
use App\Modules\Procurement\Requests\ResponseDecisionRequest;
use App\Modules\Procurement\Services\PurchaseOrderService;
use Illuminate\Http\JsonResponse;

/** Manager decision on a counter-offer / partial quantity. */
class VendorResponseController extends Controller
{
    public function decide(ResponseDecisionRequest $request, VendorResponse $vendorResponse, PurchaseOrderService $service): JsonResponse
    {
        $v = $request->validated();

        return response()->json($service->decideResponse($vendorResponse, $v['decision'], $v['comment'] ?? null));
    }
}
