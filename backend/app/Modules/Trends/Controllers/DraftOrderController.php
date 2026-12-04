<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Trends\Services\DraftOrder;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Hand-off to Procurement. Approved Trend Analyzer items are gathered into ONE draft order
 * that a person reviews and exports. Nothing here touches Item Master, stock or purchase orders,
 * and the draft carries no supplier, price or PO number.
 *
 * Needs schema proposal 002 (table trend_draft_orders).
 */
class DraftOrderController extends Controller
{
    private const KEY = [
        'source' => ['required', 'in:recommendation,idea'],
        'id' => ['required', 'integer', 'min:1'],
    ];

    /** GET /api/trends/handoff : approved items not yet in a draft, plus the open draft. */
    public function overview(): JsonResponse
    {
        // DEMO MODE: until the draft table exists, only READ the approved items. Nothing is written.
        if (! Schema::hasTable('trend_draft_orders')) {
            return response()->json(['demo' => true, 'available' => array_values($this->available()), 'draft' => null, 'last_exported' => null]);
        }

        return response()->json([
            'available' => array_values($this->available()),
            'draft' => $this->presentDraft($this->openDraft()),
            'last_exported' => $this->presentDraft(DB::table('trend_draft_orders')->where('status', 'exported')->orderByDesc('draft_id')->first()),
        ]);
    }

    /** POST /api/trends/draft/items  {items:[{source,id}], decided_by?} */
    public function addItems(Request $request): JsonResponse
    {
        $data = $request->validate([
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.source' => self::KEY['source'],
            'items.*.id' => self::KEY['id'],
            'decided_by' => ['sometimes', 'nullable', 'string', 'max:100'],
        ]);

        return $this->mutate(function (array $items, $draftId) use ($data) {
            $available = collect($this->available())->keyBy(fn ($i) => $i['source'].':'.$i['source_id']);
            $new = [];
            foreach ($data['items'] as $want) {
                $found = $available->get($want['source'].':'.$want['id']);
                if (! $found) {
                    throw new DomainException('One of the items is not approved, or is already in a draft order.');
                }
                $new[] = $found;
            }

            return DraftOrder::add($items, $new);
        }, createIfMissing: true, by: $data['decided_by'] ?? null);
    }

    /** PATCH /api/trends/draft/items  {source,id,quantity} */
    public function setQuantity(Request $request): JsonResponse
    {
        $d = $request->validate(self::KEY + ['quantity' => ['required', 'integer', 'min:1', 'max:100000']]);

        return $this->mutate(fn (array $items) => DraftOrder::setQuantity($items, $d['source'], (int) $d['id'], (int) $d['quantity']));
    }

    /** POST /api/trends/draft/items/remove  {source,id} */
    public function removeItem(Request $request): JsonResponse
    {
        $d = $request->validate(self::KEY);

        return $this->mutate(fn (array $items) => DraftOrder::remove($items, $d['source'], (int) $d['id']));
    }

    /** DELETE /api/trends/draft : throw the open draft away. Its items become available again. */
    public function cancel(): JsonResponse
    {
        if ($r = $this->needsTable()) {
            return $r;
        }
        $draft = $this->openDraft();
        if (! $draft) {
            return response()->json(['message' => 'There is no open draft order.'], 404);
        }
        DB::table('trend_draft_orders')->where('draft_id', $draft->draft_id)->where('status', 'draft')
            ->update(['status' => 'cancelled', 'updated_at' => $this->now()]);

        return response()->json(['cancelled' => true]);
    }

    /**
     * GET /api/trends/draft/export?format=json|csv
     * JSON = the hand-off to Procurement: it closes the draft (status exported) so it cannot be changed.
     * CSV is only for people to read: it does not close anything.
     */
    public function export(Request $request): Response
    {
        if ($r = $this->needsTable()) {
            return $r;
        }
        $format = $request->validate(['format' => ['required', 'in:json,csv']])['format'];

        $result = DB::transaction(function () use ($format) {
            $row = DB::table('trend_draft_orders')->where('status', 'draft')->orderByDesc('draft_id')->lockForUpdate()->first();
            if (! $row) {
                return null;
            }
            $items = json_decode((string) $row->items, true) ?: [];
            if ($items === []) {
                return false;
            }
            if ($format === 'json') {
                DB::table('trend_draft_orders')->where('draft_id', $row->draft_id)->update([
                    'status' => 'exported', 'exported_at' => $this->now(), 'export_format' => 'json', 'updated_at' => $this->now(),
                ]);
                $row = DB::table('trend_draft_orders')->where('draft_id', $row->draft_id)->first();
            }

            return $this->toArray($row);
        });

        if ($result === null) {
            return response()->json(['message' => 'There is no open draft order.'], 404);
        }
        if ($result === false) {
            return response()->json(['message' => 'The draft order is empty.'], 422);
        }

        $stamp = now()->utc()->format('Ymd_His');
        if ($format === 'json') {
            return response()->json(DraftOrder::document($result), 200, [
                'Content-Disposition' => 'attachment; filename="draft_order_'.$result['draft_id'].'_'.$stamp.'.json"',
            ]);
        }

        $out = fopen('php://temp', 'r+');
        foreach (DraftOrder::csvRows($result) as $line) {
            fputcsv($out, $line);
        }
        rewind($out);
        $csv = stream_get_contents($out);
        fclose($out);

        return response($csv, 200, ['Content-Type' => 'text/csv; charset=UTF-8', 'Content-Disposition' => 'attachment; filename="draft_order_'.$result['draft_id'].'_'.$stamp.'.csv"']);
    }

    // ---- helpers ----------------------------------------------------------------------------

    /** Run a change on the open draft's items under a row lock. */
    private function mutate(callable $change, bool $createIfMissing = false, ?string $by = null): JsonResponse
    {
        if ($r = $this->needsTable()) {
            return $r;
        }
        try {
            $draft = DB::transaction(function () use ($change, $createIfMissing, $by) {
                $row = DB::table('trend_draft_orders')->where('status', 'draft')->orderByDesc('draft_id')->lockForUpdate()->first();
                if (! $row) {
                    if (! $createIfMissing) {
                        throw new DomainException('There is no open draft order.');
                    }
                    $id = (int) DB::table('trend_draft_orders')->insertGetId([
                        'status' => 'draft', 'created_by' => $by ?: 'unknown (login not built yet)',
                        'created_at' => $this->now(), 'items' => '[]',
                    ], 'draft_id');
                    $row = DB::table('trend_draft_orders')->where('draft_id', $id)->first();
                }
                $items = $change(json_decode((string) $row->items, true) ?: [], (int) $row->draft_id);
                DB::table('trend_draft_orders')->where('draft_id', $row->draft_id)->update([
                    'items' => json_encode(array_values($items), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    'updated_at' => $this->now(),
                ]);

                return DB::table('trend_draft_orders')->where('draft_id', $row->draft_id)->first();
            });
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 409);
        }

        return response()->json($this->presentDraft($draft));
    }

    /** Approved items (reorder suggestions and new-product ideas) that are not in any live draft. */
    private function available(): array
    {
        $taken = [];
        $drafts = Schema::hasTable('trend_draft_orders') ? DB::table('trend_draft_orders')->whereIn('status', ['draft', 'exported'])->get(['items']) : [];
        foreach ($drafts as $d) {
            foreach (json_decode((string) $d->items, true) ?: [] as $i) {
                $taken[$i['source'].':'.$i['source_id']] = true;
            }
        }

        $out = [];
        foreach (DB::table('ai_recommendations')->where('status', 'approved')->orderBy('recommend_id')->get() as $r) {
            $o = json_decode((string) $r->original_payload_json, true) ?: [];
            $p = json_decode((string) $r->payload_json, true) ?: [];
            $key = 'recommendation:'.$r->recommend_id;
            if (isset($taken[$key]) || $r->recommend_qty === null) {
                continue;
            }
            $out[$key] = DraftOrder::item('recommendation', (int) $r->recommend_id, (int) $r->product_id, (string) $r->product_name,
                (int) $r->recommend_qty, isset($o['suggested_qty']) ? (int) $o['suggested_qty'] : null,
                isset($o['trend_score']) ? (int) $o['trend_score'] : null, $o['trend_confidence'] ?? null, $o['trend_direction'] ?? null,
                'Trend: '.implode(', ', $p['keywords'] ?? $o['keywords'] ?? []));
        }

        if (Schema::hasColumn('inventory_opportunities', 'decision_status')) {
            $opps = DB::table('inventory_opportunities')->where('inventory_status', 'new_product_opportunity')->where('decision_status', 'approved')->orderBy('opportunity_id')->get();
            $insights = DB::table('trend_insights')->whereIn('insights_id', $opps->pluck('insights_id'))->get()->keyBy('insights_id');
            foreach ($opps as $op) {
                $key = 'idea:'.$op->opportunity_id;
                if (isset($taken[$key]) || $op->recommendation_qty === null) {
                    continue;
                }
                $history = json_decode((string) $op->decision_history, true) ?: [];
                $ins = $insights->get($op->insights_id);
                $summary = $ins ? (json_decode((string) $ins->source_summary, true) ?: []) : [];
                $out[$key] = DraftOrder::item('idea', (int) $op->opportunity_id, null, (string) $op->product_name,
                    (int) $op->recommendation_qty, isset($history[0]['quantity_before']) ? (int) $history[0]['quantity_before'] : (int) $op->recommendation_qty,
                    $ins ? (int) $ins->trend_score : null, $summary['confidence'] ?? null, $summary['direction'] ?? null,
                    'New product, not in Item Master. Test quantity.');
            }
        }

        return $out;
    }

    private function openDraft(): ?object
    {
        return DB::table('trend_draft_orders')->where('status', 'draft')->orderByDesc('draft_id')->first() ?: null;
    }

    private function toArray(object $row): array
    {
        return [
            'draft_id' => (int) $row->draft_id, 'status' => $row->status, 'created_by' => $row->created_by,
            'created_at' => $row->created_at, 'exported_at' => $row->exported_at,
            'items' => json_decode((string) $row->items, true) ?: [],
        ];
    }

    private function presentDraft(?object $row): ?array
    {
        return $row ? DraftOrder::document($this->toArray($row)) : null;
    }

    private function needsTable(): ?JsonResponse
    {
        return Schema::hasTable('trend_draft_orders') ? null
            : response()->json(['message' => 'Draft orders are not enabled yet: the database change (schema proposal 002) has not been applied.'], 503);
    }

    private function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s');
    }
}
