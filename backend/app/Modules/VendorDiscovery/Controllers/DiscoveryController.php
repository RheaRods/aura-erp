<?php

namespace App\Modules\VendorDiscovery\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Requests\DecisionRequest;
use App\Modules\VendorDiscovery\Services\DiscoveryService;
use Illuminate\Http\JsonResponse;

class DiscoveryController extends Controller
{
    public function __construct(private readonly DiscoveryService $service) {}

    public function candidates(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json(['candidates' => $this->service->candidates($procurementRequest->id)]);
    }

    /** Runs the web search and queues the results for manager review. Nothing becomes a supplier here. */
    public function search(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->search($procurementRequest));
    }

    public function approve(DecisionRequest $request, string $candidate): JsonResponse
    {
        return response()->json($this->service->approve($candidate, $request->validated('comment')));
    }

    public function reject(DecisionRequest $request, string $candidate): JsonResponse
    {
        return response()->json($this->service->reject($candidate, $request->validated('comment')));
    }
}
