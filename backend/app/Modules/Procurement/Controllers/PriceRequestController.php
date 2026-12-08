<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Services\PriceRequestService;
use App\Modules\Procurement\Services\SupplierMailer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Vendor Ranking: ask several suppliers for their price, and compare the answers. */
class PriceRequestController extends Controller
{
    public function index(ProcurementRequest $procurementRequest, SupplierMailer $mailer): JsonResponse
    {
        $delivery = $mailer->delivery(null);

        return response()->json([
            'data' => array_values(PriceRequestService::answers($procurementRequest->id)),
            'mail' => ['mode' => $delivery['mode'], 'to' => $delivery['mode'] === 'test' ? $delivery['to'] : null],
        ]);
    }

    public function store(Request $request, ProcurementRequest $procurementRequest, PriceRequestService $service): JsonResponse
    {
        $v = $request->validate([
            'supplier_ids' => ['required', 'array', 'min:1', 'max:5'],
            'supplier_ids.*' => ['required', 'integer', 'distinct'],
            'reply_by' => ['required', 'date_format:Y-m-d', 'after_or_equal:'.now(config('procurement.business_hours.timezone'))->toDateString()],
            'note' => ['nullable', 'string', 'max:500'],
        ], ['reply_by.after_or_equal' => 'Choose today or a later day.'], ['supplier_ids' => 'suppliers']);

        return response()->json($service->ask($procurementRequest, array_map('intval', $v['supplier_ids']), $v['reply_by'], $v['note'] ?? null));
    }
}
