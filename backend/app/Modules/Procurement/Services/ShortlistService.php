<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\ProcurementShortlist;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Services\Agents\AiAnalysisService;
use App\Modules\Procurement\Services\Scoring\ScoringService;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Support\Facades\DB;

/**
 * Manual top 3 (flow steps 2–7, by hand in P2): candidate suppliers for a
 * request, the manager's ranked pick, and the single approve / reject.
 * The AI top 3 only pre-fills the same save() call.
 */
class ShortlistService
{
    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly ApprovalRules $rules,
        private readonly RequestService $requests,
        private readonly PurchaseOrderService $orders,
        private readonly AuditLogger $audit,
        private readonly ScoringService $scoring,
        private readonly AiAnalysisService $ai,
    ) {}

    /**
     * Candidates sorted by the P3 composite score (code, no AI), each with
     * score, confidence, flags and the full evidence, plus a suggested top 3
     * the manager can pre-fill (and still edit) before approving.
     */
    public function candidates(ProcurementRequest $request): array
    {
        $ranking = $this->scoring->rank($request);

        $candidates = array_map(fn ($c) => $c + [
            // summary fields the Vendor Ranking table shows
            'deliveries' => $c['evidence']['inputs']['orders'],
            'on_time_pct' => $c['evidence']['inputs']['on_time_pct'],
            'quality_issue_pct' => $c['evidence']['inputs']['orders'] ? $c['evidence']['inputs']['issue_pct'] : null,
            'avg_delay_days' => $c['evidence']['inputs']['avg_delay_days'],
            'distance_km' => $c['evidence']['inputs']['distance_km'],
        ], $ranking['candidates']);

        return [
            'request_id' => $request->id,
            'request_type' => $ranking['request_type'],
            'excluded_supplier_ids' => $ranking['excluded_supplier_ids'],
            'candidates' => $candidates,
            'suggested_top3' => $ranking['suggested_top3'],
            'needs_discovery' => $ranking['needs_discovery'],
            'ai' => $this->ai->latest($request, $ranking), // saved analysis, never a live LLM call
            'shortlist' => $request->shortlist()->with('supplier:supplier_id,name,city')->get(),
        ];
    }

    /**
     * Save the manager's ranked pick (1–3 suppliers), replacing any earlier
     * unapproved pick. items: [{supplier_id, rank, notes?, unit_price?}]
     * $fromAi: the form was filled with the AI top 3 (it may have been edited since).
     */
    public function save(ProcurementRequest $request, array $items, bool $fromAi = false): array
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        return DB::transaction(function () use ($request, $items, $fromAi) {
            $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($request->id);
            $this->assertOpenForShortlist($request);

            $ranks = array_column($items, 'rank');
            sort($ranks);
            if ($ranks !== range(1, count($items))) {
                throw new ProcurementException('Ranks must be 1, 2, 3 in order, with no gaps or repeats.');
            }

            $excluded = $this->requests->excludedSupplierIds($request);
            $names = Supplier::query()->whereIn('supplier_id', array_column($items, 'supplier_id'))->pluck('name', 'supplier_id');

            $old = ProcurementShortlist::query()->where('request_id', $request->id)->get(['supplier_id', 'rank', 'status'])->toArray();
            ProcurementShortlist::query()->where('request_id', $request->id)->delete();

            // Snapshot the server-side P3 scores at pick time (never trust client scores).
            $ranking = $this->scoring->rank($request);
            $scored = collect($ranking['candidates'])->keyBy('supplier_id');
            $this->ai->logCodeScores($request, $ranking);

            // 'ai' only if the saved order really is the AI's current top 3.
            $aiRun = $fromAi ? $this->ai->latest($request, $ranking) : null;
            $order = array_column($items, 'supplier_id', 'rank');
            ksort($order);
            $isAiTop3 = $aiRun && ! $aiRun['stale'] && array_map('intval', array_values($order)) === array_column($aiRun['picks'], 'supplier_id');
            $source = $isAiTop3 ? 'ai' : 'manual';

            $saved = [];
            foreach ($items as $item) {
                $supplierId = (int) $item['supplier_id'];
                if (! isset($names[$supplierId])) {
                    throw new ProcurementException("Supplier #{$supplierId} doesn't exist.");
                }
                if (in_array($supplierId, $excluded, true)) {
                    throw new ProcurementException("{$names[$supplierId]} already declined or timed out for this request and is excluded.");
                }
                $quotedPrice = $scored[$supplierId]['quoted_price'] ?? null;
                $unitPrice = isset($item['unit_price']) && $item['unit_price'] !== '' ? (float) $item['unit_price'] : $quotedPrice;

                $saved[] = ProcurementShortlist::create([
                    'request_id' => $request->id,
                    'supplier_id' => $supplierId,
                    'rank' => (int) $item['rank'],
                    'source' => $source,
                    'status' => 'proposed',
                    'notes' => $item['notes'] ?? null,
                    'created_by' => $this->actingUser->id(),
                    // Prices used + the P3 code scores at the moment of picking.
                    'scores' => [
                        'quoted_price' => $quotedPrice,
                        'unit_price' => $unitPrice,
                        'composite' => $scored[$supplierId]['composite'] ?? null,
                        'confidence' => $scored[$supplierId]['confidence'] ?? null,
                        'scored_rank' => $scored[$supplierId]['rank'] ?? null,
                        'flags' => array_map(fn ($f) => $f['level'].':'.$f['code'], $scored[$supplierId]['flags'] ?? []),
                        'sub_scores' => $scored[$supplierId]['evidence']['sub_scores'] ?? null,
                    ],
                ]);
            }

            $this->audit->log('SHORTLIST_SAVED', 'procurement_request', $request->id, $old ? ['shortlist' => $old] : null, [
                'source' => $source,
                'ai' => $aiRun ? ($isAiTop3 ? 'unchanged' : 'edited') : null,
                'ai_run_id' => $aiRun['run_id'] ?? null,
                'shortlist' => array_map(fn ($s) => ['rank' => $s->rank, 'supplier_id' => $s->supplier_id, 'supplier' => $names[$s->supplier_id], 'unit_price' => $s->scores['unit_price']], $saved),
            ]);

            return $this->candidates($request);
        });
    }

    /** Manager approves the whole top 3 once; a draft PO is created for rank #1. */
    public function approve(ProcurementRequest $request, ?string $comment): array
    {
        return DB::transaction(function () use ($request, $comment) {
            $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($request->id);
            $this->assertOpenForShortlist($request);

            $rows = ProcurementShortlist::query()->where('request_id', $request->id)->where('status', 'proposed')->orderBy('rank')->get();
            if ($rows->isEmpty()) {
                throw new ProcurementException('There is no proposed top 3 to approve. Pick suppliers first.');
            }
            $top = $rows->first();
            $unitPrice = (float) ($top->scores['unit_price'] ?? 0);
            if ($unitPrice <= 0) {
                throw new ProcurementException('The rank #1 supplier has no price. Enter the agreed unit price when picking the top 3.');
            }
            $amount = round($unitPrice * (float) $request->quantity, 2);

            $this->rules->assertCanApprove($amount, $request->requested_by, 'top 3');

            $now = now();
            ProcurementShortlist::query()->where('request_id', $request->id)->where('status', 'proposed')->update([
                'status' => 'approved',
                'approved_by' => $this->actingUser->id(),
                'approved_at' => $now,
                'decision_comment' => $comment,
                'updated_at' => $now,
            ]);

            $request->update([
                'status' => 'approved',
                'approved_by' => $this->actingUser->id(),
                'approved_at' => $now,
                'supplier_id' => $top->supplier_id,
                'total_estimate' => $amount, // the approved amount (10% fallback rule)
            ]);

            $this->audit->log('SHORTLIST_APPROVED', 'procurement_request', $request->id, ['status' => 'pending'], [
                'status' => 'approved',
                'approved_amount' => $amount,
                'rank1_supplier_id' => $top->supplier_id,
                'comment' => $comment,
            ]);

            $po = $this->orders->createDraftForRank($request, $top, $this->actingUser->id(), $now, autoApproved: false);

            return ['request_id' => $request->id, 'purchase_order_id' => $po->id, 'po_number' => $po->po_number];
        });
    }

    public function reject(ProcurementRequest $request, string $comment): void
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        DB::transaction(function () use ($request, $comment) {
            $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($request->id);
            $count = ProcurementShortlist::query()->where('request_id', $request->id)->where('status', 'proposed')->update([
                'status' => 'rejected',
                'decision_comment' => $comment,
                'updated_at' => now(),
            ]);
            if ($count === 0) {
                throw new ProcurementException('There is no proposed top 3 to reject.');
            }
            $this->audit->log('SHORTLIST_REJECTED', 'procurement_request', $request->id, null, ['comment' => $comment]);
        });
    }

    private function assertOpenForShortlist(ProcurementRequest $request): void
    {
        if ($request->status !== 'pending') {
            throw new ProcurementException("Request {$request->request_number} is {$request->status}; a top 3 can only be picked while it is pending.");
        }
    }
}
