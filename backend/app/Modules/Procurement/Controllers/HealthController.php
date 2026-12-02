<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Services\Agents\AgentsClient;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/** GET /api/procurement/health: is the DB reachable, and is AI available? */
class HealthController extends Controller
{
    public function __invoke(AgentsClient $agents, ActingUser $actingUser): JsonResponse
    {
        $db = $this->checkDatabase();
        $ai = $agents->status();

        return response()->json([
            'db' => $db,
            'agents' => $ai, // ok, fake (demo answers), model
            // UI: "AI available" vs "AI unavailable – manual mode"
            'mode' => $ai['ok'] ? 'ai' : 'manual',
            'acting_user' => $actingUser->toArray(),
        ]);
    }

    /** Read-only probe: one SELECT inside a READ ONLY transaction, always rolled back. */
    private function checkDatabase(): array
    {
        $start = microtime(true);
        $connection = DB::connection();

        try {
            $connection->beginTransaction();
            try {
                $connection->statement('SET TRANSACTION READ ONLY');
                $connection->select('select 1 as ok');
            } finally {
                $connection->rollBack();
            }

            return ['ok' => true, 'latency_ms' => (int) round((microtime(true) - $start) * 1000)];
        } catch (Throwable $e) {
            // Details go to the log only; they can include host names.
            Log::warning('Procurement health: DB check failed', ['error' => $e->getMessage()]);

            return ['ok' => false, 'error' => 'Database unreachable'];
        }
    }
}
