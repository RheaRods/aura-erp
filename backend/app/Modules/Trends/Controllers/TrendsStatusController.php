<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Throwable;

class TrendsStatusController extends Controller
{
    /** The five existing tables this module reads and writes (read-only here). */
    private const TABLES = [
        'trend_search_runs',
        'trend_source',
        'trend_insights',
        'inventory_opportunities',
        'ai_recommendations',
    ];

    /** GET /api/trends/ping : proves the module is wired and can read the database. */
    public function ping(): JsonResponse
    {
        try {
            $counts = [];
            foreach (self::TABLES as $table) {
                $counts[$table] = DB::table($table)->count();
            }

            return response()->json([
                'module' => 'trends',
                'status' => 'ok',
                'rows_per_table' => $counts,
                'item_master_products' => DB::table('item_master')->count(),
            ]);
        } catch (Throwable $e) {
            return response()->json([
                'module' => 'trends',
                'status' => 'error',
                'message' => $e->getMessage(),
            ], 500);
        }
    }
}