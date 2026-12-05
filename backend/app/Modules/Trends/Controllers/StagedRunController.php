<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Trends\Services\StagedRunService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * "Run trend engine", in three steps the page can show one at a time.
 * A decision is never made here: every card still waits for a person.
 */
class StagedRunController extends Controller
{
    public function __construct(private StagedRunService $service)
    {
    }

    /** POST /api/trends/run/start  Body (optional): {"region": "Goa"} */
    public function start(Request $request): JsonResponse
    {
        $data = $request->validate(['region' => ['sometimes', 'string', 'max:50']]);
        $out = $this->service->start($data['region'] ?? 'Goa');

        return response()->json($out['body'], $out['http']);
    }

    /** POST /api/trends/run/{id}/extract */
    public function extract(int $id): JsonResponse
    {
        $out = $this->service->extract($id);

        return response()->json($out['body'], $out['http']);
    }

    /** POST /api/trends/run/{id}/analyze */
    public function analyze(int $id): JsonResponse
    {
        $out = $this->service->analyze($id);

        return response()->json($out['body'], $out['http']);
    }
}
