<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Requests\DecisionRequest;
use App\Modules\Procurement\Requests\SaveShortlistRequest;
use App\Modules\Procurement\Services\ShortlistService;
use Illuminate\Http\JsonResponse;

/** Vendor Ranking: candidates, manual top 3, single approve / reject. */
class ShortlistController extends Controller
{
    public function __construct(private readonly ShortlistService $service) {}

    public function candidates(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->candidates($procurementRequest->load('product')));
    }

    public function save(SaveShortlistRequest $request, ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->save($procurementRequest, $request->validated('items'), $request->boolean('from_ai')));
    }

    public function approve(DecisionRequest $request, ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->approve($procurementRequest, $request->validated('comment')));
    }

    public function reject(DecisionRequest $request, ProcurementRequest $procurementRequest): JsonResponse
    {
        $this->service->reject($procurementRequest, $request->validated('comment'));

        return response()->json(['status' => 'rejected']);
    }
}
