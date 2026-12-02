<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Requests\StoreProcurementRequest;
use App\Modules\Procurement\Services\RequestService;
use App\Modules\Procurement\Services\RequestTimeline;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RequestController extends Controller
{
    public function __construct(private readonly RequestService $service) {}

    public function index(Request $request): JsonResponse
    {
        $v = $request->validate([
            'status' => ['nullable', Rule::in(ProcurementRequest::STATUSES)],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $page = $this->service->list($v['status'] ?? null, $v['search'] ?? null, $v['per_page'] ?? 25);

        return response()->json([
            'data' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function show(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->detail($procurementRequest));
    }

    public function timeline(ProcurementRequest $procurementRequest, RequestTimeline $timeline): JsonResponse
    {
        return response()->json(['data' => $timeline->for($procurementRequest)]);
    }

    public function store(StoreProcurementRequest $request): JsonResponse
    {
        $created = $this->service->create($request->validated());

        return response()->json($this->service->detail($created), 201);
    }
}
