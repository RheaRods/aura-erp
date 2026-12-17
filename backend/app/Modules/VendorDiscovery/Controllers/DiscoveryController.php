<?php

namespace App\Modules\VendorDiscovery\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Requests\DecisionRequest;
use App\Modules\VendorDiscovery\Services\DiscoveryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DiscoveryController extends Controller
{
    public function __construct(private readonly DiscoveryService $service) {}

    public function candidates(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json(['candidates' => $this->service->candidates($procurementRequest->id)]);
    }

    /** Runs the web search and queues the results for manager review. Nothing becomes a supplier here. */
    public function search(Request $request, ProcurementRequest $procurementRequest): JsonResponse
    {
        // "Search wider" = the manager also wants vendors from all over India.
        return response()->json($this->service->search($procurementRequest, $request->boolean('wider')));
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
