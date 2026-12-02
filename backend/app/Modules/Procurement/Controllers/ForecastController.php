<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Services\ForecastService;
use Illuminate\Http\JsonResponse;

/** GET /api/procurement/forecast-items: forecast rows not yet turned into requests (read-only). */
class ForecastController extends Controller
{
    public function index(ForecastService $forecast): JsonResponse
    {
        return response()->json(['data' => $forecast->open()]);
    }
}
