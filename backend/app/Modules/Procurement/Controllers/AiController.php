<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Services\Agents\AiAnalysisService;
use App\Modules\Procurement\Services\Agents\AiEmailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** AI help for the forms. It never decides or sends anything; 503 = carry on by hand. */
class AiController extends Controller
{
    public function analyse(Request $request, ProcurementRequest $procurementRequest, AiAnalysisService $service): JsonResponse
    {
        $v = $request->validate(['force' => ['nullable', 'boolean']]);

        return response()->json(['ai' => $service->run($procurementRequest, (bool) ($v['force'] ?? false))]);
    }

    public function draftEmail(PurchaseOrder $purchaseOrder, AiEmailService $service): JsonResponse
    {
        return response()->json($service->draft($purchaseOrder));
    }

    public function classifyReply(Request $request, PurchaseOrder $purchaseOrder, AiEmailService $service): JsonResponse
    {
        $v = $request->validate(['text' => ['required', 'string', 'max:4000']]);

        return response()->json($service->classify($purchaseOrder, $v['text']));
    }
}
