<?php

namespace App\Modules\Ocr\Controllers;

use App\Modules\Ocr\Services\ToleranceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

/**
 * The allowed small shortage, set by the OWNER. Fixed units or a percentage, for everything, for one category
 * or for one product. Changing it never changes a purchase order or a bill that already exists.
 */
class ToleranceController extends Controller
{
    public function __construct(private ToleranceService $tolerance)
    {
    }

    public function index(): JsonResponse
    {
        return response()->json($this->tolerance->all());
    }

    public function store(Request $request): JsonResponse
    {
        $d = $request->validate([
            'scope' => ['required', 'string', 'in:global,category,product'],
            'scope_value' => ['nullable', 'string', 'max:120', 'required_unless:scope,global'],
            'tolerance_type' => ['required', 'string', 'in:quantity,percentage'],
            'tolerance_value' => ['required', 'numeric', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
            'updated_by' => ['nullable', 'string', 'max:120'],
        ]);

        return response()->json($this->tolerance->save($d, $d['updated_by'] ?? null));
    }

    public function destroy(Request $request, int $tolerance): JsonResponse
    {
        return response()->json($this->tolerance->disable($tolerance, $request->input('by')));
    }
}