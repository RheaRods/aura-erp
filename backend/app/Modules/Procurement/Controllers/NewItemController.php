<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Services\NewItemService;
use Illuminate\Http\JsonResponse;

/** "Add to item master" for a received new item: GET = pre-filled preview, POST = manager's confirm. */
class NewItemController extends Controller
{
    public function __construct(private readonly NewItemService $service) {}

    public function show(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->preview($procurementRequest));
    }

    public function store(ProcurementRequest $procurementRequest): JsonResponse
    {
        return response()->json($this->service->confirm($procurementRequest), 201);
    }
}
