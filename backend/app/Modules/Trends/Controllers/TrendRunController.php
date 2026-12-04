<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Trends\Services\TrendRunService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TrendRunController extends Controller
{
    public function __construct(private TrendRunService $service)
    {
    }

    /** POST /api/trends/run : "Run agent now". Body (optional): {"region": "Goa"} */
    public function run(Request $request): JsonResponse
    {
        $data = $request->validate(['region' => ['sometimes', 'string', 'max:50']]);
        $out = $this->service->start($data['region'] ?? 'Goa');

        return response()->json($out['body'], $out['http']);
    }

    /** GET /api/trends/runs : the 20 most recent runs. */
    public function index(): JsonResponse
    {
        return response()->json(
            DB::table('trend_search_runs')->orderByDesc('run_id')->limit(20)->get()
        );
    }

    /** GET /api/trends/runs/{id} : one run with its sources, insights, opportunities and recommendations. */
    public function show(int $id): JsonResponse
    {
        $run = DB::table('trend_search_runs')->where('run_id', $id)->first();
        if (! $run) {
            return response()->json(['message' => 'Run not found.'], 404);
        }

        $insights = DB::table('trend_insights')->where('run_id', $id)->orderByDesc('trend_score')->get()
            ->map(function ($row) {
                $row->source_summary = json_decode((string) $row->source_summary, true);

                return $row;
            });

        $opportunities = DB::table('inventory_opportunities')
            ->whereIn('insights_id', $insights->pluck('insights_id'))
            ->orderBy('opportunity_id')->get();

        $recommendations = DB::table('ai_recommendations')
            ->whereRaw("(payload_json->>'run_id')::int = ?", [$id])
            ->orderBy('recommend_id')->get()
            ->map(function ($row) {
                $row->payload_json = json_decode((string) $row->payload_json, true);
                $row->original_payload_json = json_decode((string) $row->original_payload_json, true);

                return $row;
            });

        return response()->json([
            'run' => $run,
            'sources' => DB::table('trend_source')->where('run_id', $id)->orderBy('source_id')->get(),
            'insights' => $insights,
            'opportunities' => $opportunities,
            'recommendations' => $recommendations,
        ]);
    }
}