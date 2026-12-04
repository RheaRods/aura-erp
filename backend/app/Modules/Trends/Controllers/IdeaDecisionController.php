<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Trends\Services\DecisionRules;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;

/**
 * Approve / reject / ignore / edit a NEW-PRODUCT idea (row of inventory_opportunities).
 * Same rules as reorder suggestions (DecisionRules). Approval never adds the product
 * to Item Master and never orders anything; the quantity is an illustrative test amount.
 * The first quantity the agent proposed stays in decision_history (quantity_before of the first entry).
 */
class IdeaDecisionController extends Controller
{
    private const COMMON = [
        'quantity' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100000'],
        'note' => ['sometimes', 'nullable', 'string', 'max:500'],
        'decided_by' => ['sometimes', 'nullable', 'string', 'max:100'],
    ];

    public function approve(Request $request, int $id): JsonResponse
    {
        return $this->decide('approve', $id, $request->validate(self::COMMON));
    }

    public function reject(Request $request, int $id): JsonResponse
    {
        return $this->decide('reject', $id, $request->validate(self::COMMON + ['reason' => ['required', 'string', 'max:500']]));
    }

    public function ignore(Request $request, int $id): JsonResponse
    {
        return $this->decide('ignore', $id, $request->validate(self::COMMON));
    }

    public function edit(Request $request, int $id): JsonResponse
    {
        return $this->decide('edit', $id, $request->validate(['quantity' => ['required', 'integer', 'min:1', 'max:100000']] + self::COMMON));
    }

    private function decide(string $action, int $id, array $input): JsonResponse
    {
        if (! Schema::hasColumn('inventory_opportunities', 'decision_status')) {
            return response()->json(['message' => 'Decisions on new-product ideas are not enabled yet: the database change (schema proposal 001) has not been applied.'], 503);
        }

        try {
            $updated = DB::transaction(function () use ($action, $id, $input) {
                $row = DB::table('inventory_opportunities')->where('opportunity_id', $id)->lockForUpdate()->first();
                if (! $row) {
                    abort(404, 'Idea not found.');
                }
                if ($row->inventory_status !== 'new_product_opportunity') {
                    throw new DomainException('This row is not a new-product idea.');
                }

                $history = json_decode((string) $row->decision_history, true) ?: [];
                $edited = collect($history)->contains(fn ($h) => ($h['quantity_before'] ?? null) !== ($h['quantity_after'] ?? null));

                $new = DecisionRules::apply($action, [
                    'status' => (string) $row->decision_status,
                    'recommend_qty' => $row->recommendation_qty !== null ? (int) $row->recommendation_qty : null,
                    'edited' => $edited,
                    'payload' => ['history' => $history],
                ], $input, now()->utc()->format('Y-m-d H:i:s'));

                $last = end($new['payload']['history']);
                $final = $new['status'] !== 'pending';

                DB::table('inventory_opportunities')->where('opportunity_id', $id)->update([
                    'decision_status' => $new['status'],
                    'recommendation_qty' => $new['recommend_qty'],
                    'decided_by' => $final ? $last['by'] : null,
                    'decided_at' => $final ? $last['at'] : null,
                    'decision_note' => $new['rejection_reason'] ?? ($last['note'] ?? null),
                    'decision_history' => json_encode($new['payload']['history'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                ]);

                return DB::table('inventory_opportunities')->where('opportunity_id', $id)->first();
            });
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 409);
        }

        $updated->decision_history = json_decode((string) $updated->decision_history, true);

        return response()->json($updated);
    }
}
