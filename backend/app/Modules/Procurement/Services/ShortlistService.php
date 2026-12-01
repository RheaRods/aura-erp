<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\ProcurementShortlist;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Support\Facades\DB;

/**
 * Manual top 3 (flow steps 2–7, by hand in P2): candidate suppliers for a
 * request, the manager's ranked pick, and the single approve / reject.
 * The AI path (P3/P4) will pre-fill the same save() call.
 */
class ShortlistService
{
    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly ApprovalRules $rules,
        private readonly RequestService $requests,
        private readonly PurchaseOrderService $orders,
        private readonly AuditLogger $audit,
    ) {}

    /**
     * Every supplier, with those that sell this product (supplier_products)
     * first, cheapest first. Includes each supplier's delivery track record
     * from supplier_order_history so the manager can choose.
     */
    public function candidates(ProcurementRequest $request): array
    {
        $excluded = $this->requests->excludedSupplierIds($request);

        $prices = DB::table('supplier_products')
            ->select('supplier_id', DB::raw('min(quoted_price) as quoted_price'), DB::raw('max(fetched_at) as fetched_at'))
            ->where('product_id', $request->product_id ?? 0)
            ->whereNotNull('quoted_price')
            ->groupBy('supplier_id');

        $history = DB::table('supplier_order_history')
            ->select('supplier_id',
                DB::raw('count(*) as deliveries'),
                DB::raw('round(avg(CASE WHEN on_time THEN 1 ELSE 0 END) * 100) as on_time_pct'),
                DB::raw('round(avg(CASE WHEN quality_issue THEN 1 ELSE 0 END) * 100) as quality_issue_pct'),
                DB::raw('round(avg(delay_days)::numeric, 1) as avg_delay_days'))
            ->groupBy('supplier_id');

        $rows = Supplier::query()
            ->from('suppliers as s')
            ->leftJoinSub($prices, 'p', 'p.supplier_id', '=', 's.supplier_id')
            ->leftJoinSub($history, 'h', 'h.supplier_id', '=', 's.supplier_id')
            ->select([
                's.supplier_id', 's.name', 's.city', 's.rating', 's.source', 's.is_previous_supplier',
                'p.quoted_price', 'p.fetched_at', 'h.deliveries', 'h.on_time_pct', 'h.quality_issue_pct', 'h.avg_delay_days',
            ])
            ->orderByRaw('(p.supplier_id IS NULL), p.quoted_price ASC NULLS LAST, s.name')
            ->get()
            ->map(fn ($r) => [
                'supplier_id' => (int) $r->supplier_id,
                'name' => $r->name,
                'city' => $r->city,
                'rating' => $r->rating,
                'source' => $r->source,
                'is_previous_supplier' => (bool) $r->is_previous_supplier,
                'sells_product' => $r->quoted_price !== null,
                'quoted_price' => $r->quoted_price !== null ? (float) $r->quoted_price : null,
                'deliveries' => (int) ($r->deliveries ?? 0),
                'on_time_pct' => $r->on_time_pct !== null ? (int) $r->on_time_pct : null,
                'quality_issue_pct' => $r->quality_issue_pct !== null ? (int) $r->quality_issue_pct : null,
                'avg_delay_days' => $r->avg_delay_days !== null ? (float) $r->avg_delay_days : null,
                'excluded' => in_array((int) $r->supplier_id, $excluded, true),
            ]);

        return [
            'request_id' => $request->id,
            'excluded_supplier_ids' => $excluded,
            'candidates' => $rows->values()->all(),
            'shortlist' => $request->shortlist()->with('supplier:supplier_id,name,city')->get(),
        ];
    }

    /**
     * Save the manager's ranked pick (1–3 suppliers), replacing any earlier
     * unapproved pick. items: [{supplier_id, rank, notes?, unit_price?}]
     */
    public function save(ProcurementRequest $request, array $items): array
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        return DB::transaction(function () use ($request, $items) {
            $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($request->id);
            $this->assertOpenForShortlist($request);

            $ranks = array_column($items, 'rank');
            sort($ranks);
            if ($ranks !== range(1, count($items))) {
                throw new ProcurementException('Ranks must be 1, 2, 3 in order, with no gaps or repeats.');
            }

            $excluded = $this->requests->excludedSupplierIds($request);
            $quoted = DB::table('supplier_products')
                ->where('product_id', $request->product_id ?? 0)
                ->whereNotNull('quoted_price')
                ->groupBy('supplier_id')
                ->selectRaw('supplier_id, min(quoted_price) AS price')
                ->pluck('price', 'supplier_id');
            $names = Supplier::query()->whereIn('supplier_id', array_column($items, 'supplier_id'))->pluck('name', 'supplier_id');

            $old = ProcurementShortlist::query()->where('request_id', $request->id)->get(['supplier_id', 'rank', 'status'])->toArray();
            ProcurementShortlist::query()->where('request_id', $request->id)->delete();

            $saved = [];
            foreach ($items as $item) {
                $supplierId = (int) $item['supplier_id'];
                if (! isset($names[$supplierId])) {
                    throw new ProcurementException("Supplier #{$supplierId} doesn't exist.");
                }
                if (in_array($supplierId, $excluded, true)) {
                    throw new ProcurementException("{$names[$supplierId]} already declined or timed out for this request and is excluded.");
                }
                $quotedPrice = isset($quoted[$supplierId]) ? (float) $quoted[$supplierId] : null;
                $unitPrice = isset($item['unit_price']) && $item['unit_price'] !== '' ? (float) $item['unit_price'] : $quotedPrice;

                $saved[] = ProcurementShortlist::create([
                    'request_id' => $request->id,
                    'supplier_id' => $supplierId,
                    'rank' => (int) $item['rank'],
                    'source' => 'manual',
                    'status' => 'proposed',
                    'notes' => $item['notes'] ?? null,
                    'created_by' => $this->actingUser->id(),
                    // P3 adds code scores here; P2 snapshots the prices used.
                    'scores' => ['quoted_price' => $quotedPrice, 'unit_price' => $unitPrice],
                ]);
            }

            $this->audit->log('SHORTLIST_SAVED', 'procurement_request', $request->id, $old ? ['shortlist' => $old] : null, [
                'source' => 'manual',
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
