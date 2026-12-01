<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** GET /api/procurement/audit: read-only audit_log viewer (procurement entity types only). */
class AuditController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $v = $request->validate([
            'entity_type' => ['nullable', Rule::in(AuditLog::ENTITY_TYPES)],
            'entity_id' => ['nullable', 'uuid'],
            'action' => ['nullable', 'string', 'max:60'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $page = AuditLog::query()
            ->from('audit_log as a')
            ->leftJoin('user_profiles as u', 'u.id', '=', 'a.user_id')
            ->select(['a.id', 'a.user_id', 'a.action', 'a.entity_type', 'a.entity_id', 'a.old_values', 'a.new_values', 'a.created_at', 'u.full_name as user_name'])
            ->whereIn('a.entity_type', AuditLog::ENTITY_TYPES)
            ->when($v['entity_type'] ?? null, fn ($q, $t) => $q->where('a.entity_type', $t))
            ->when($v['entity_id'] ?? null, fn ($q, $id) => $q->where('a.entity_id', $id))
            ->when($v['action'] ?? null, fn ($q, $act) => $q->where('a.action', strtoupper($act)))
            ->orderByDesc('a.created_at')
            ->paginate($v['per_page'] ?? 25);

        return response()->json([
            'data' => $page->items(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }
}
