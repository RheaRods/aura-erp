<?php

namespace App\Modules\Owner\Controllers;

use App\Modules\Owner\Services\ActivityFeed;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

/** GET /api/owner/activity : read-only timeline of audit_log + activity_log. There is no write route. */
class ActivityController extends Controller
{
    public function __construct(private readonly ActivityFeed $feed) {}

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'module' => ['nullable', 'string', 'max:60'],
            'action' => ['nullable', 'string', 'max:60'],
            'source' => ['nullable', 'in:audit_log,activity_log'],
            'user_id' => ['nullable', 'uuid'],
            'q' => ['nullable', 'string', 'max:100'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:'.config('owner.max_per_page', 100)],
        ]);
        $f['per_page'] = (int) ($f['per_page'] ?? config('owner.default_per_page', 25));

        return response()->json($this->feed->list($f));
    }
}
