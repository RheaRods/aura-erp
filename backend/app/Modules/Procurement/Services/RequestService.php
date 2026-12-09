<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\ItemMaster;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Support\OrderRequests;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\NumberGenerator;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/** Procurement requests: the reorder signal (flow step 1), created by hand in P2. */
class RequestService
{
    /** Attempt outcomes after which a supplier isn't tried again (cancelled = said yes, never delivered). */
    private const FAILED = ['declined', 'timeout', 'cancelled'];

    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly ApprovalRules $rules,
        private readonly NumberGenerator $numbers,
        private readonly AuditLogger $audit,
        private readonly ForecastService $forecast,
    ) {}

    public function list(?string $status, ?string $search, int $perPage = 25): LengthAwarePaginator
    {
        return ProcurementRequest::query()
            ->with(['product:product_id,sku,product_name,unit_of_measure', 'supplier:supplier_id,name'])
            ->when($status, fn ($q) => $q->where('status', $status))
            ->when($search, function ($q) use ($search) {
                $term = '%'.addcslashes($search, '%_\\').'%';
                $q->where(fn ($w) => $w->where('request_number', 'ilike', $term)
                    ->orWhere('title', 'ilike', $term)
                    ->orWhere('product_name', 'ilike', $term));
            })
            ->orderByDesc('created_at')
            ->paginate($perPage);
    }

    /** Everything the detail drawer and Vendor Ranking need for one request. */
    public function detail(ProcurementRequest $request): array
    {
        $request->load([
            'product:product_id,sku,product_name,category,unit_of_measure,selling_price,reorder_level,status',
            'supplier:supplier_id,name,city',
            'shortlist.supplier:supplier_id,name,city,rating',
        ]);
        // Its orders, including ones it joined as an extra item.
        $request->setRelation('purchaseOrders', OrderRequests::whereCarries(PurchaseOrder::query(), $request->id)
            ->with(['supplier:supplier_id,name', 'lines', 'dispatchAttempts', 'vendorResponses'])->orderBy('created_at')->get());

        // Same rule as excludedSupplierIds(), from the rows loaded above.
        $excluded = $request->purchaseOrders->flatMap->dispatchAttempts
            ->whereIn('outcome', self::FAILED)
            ->map(fn ($a) => (int) $a->supplier_id)->unique()->values()->all();
        $names = DB::table('user_profiles')
            ->whereIn('id', array_filter([$request->requested_by, $request->approved_by]))
            ->pluck('full_name', 'id');

        return [
            'request' => $request,
            'requested_by_name' => $names[$request->requested_by] ?? null,
            'approved_by_name' => $names[$request->approved_by] ?? null,
            'excluded_supplier_ids' => $excluded,
            // All approved suppliers declined / timed out: a new top 3 is needed.
            'needs_rediscovery' => $request->status === 'pending' && $excluded !== [],
        ];
    }

    public function create(array $data): ProcurementRequest
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        $newItem = $data['request_type'] === 'new_item';
        $item = $newItem ? $this->newItemFields($data) : $this->reorderFields($data);
        $sourceColumn = isset($data['source_opportunity_id']) ? 'source_opportunity_id' : 'source_recommendation_id';
        $sourceId = $data[$sourceColumn] ?? null;

        return DB::transaction(function () use ($data, $item, $sourceColumn, $sourceId) {
            // Takes the numbering lock, so the "already used" check below can't race.
            $number = $this->numbers->requestNumber();
            if ($sourceId !== null && ($existing = $this->forecast->requestFor($sourceColumn, (int) $sourceId))) {
                throw new ProcurementException("That forecast row was already turned into {$existing}.");
            }

            $request = ProcurementRequest::create($item + [
                'request_number' => $number,
                'request_type' => $data['request_type'],
                $sourceColumn => $sourceId,
                'title' => $data['title'] ?? ($data['request_type'] === 'new_item' ? 'New item: ' : 'Restock ').$item['product_name'],
                'description' => $data['description'] ?? null,
                'quantity' => $data['quantity'],
                'priority' => $data['priority'],
                'required_date' => $data['required_date'],
                'reason' => $data['reason'],
                'location' => $data['location'] ?? null,
                'status' => 'pending',          // waiting for a top 3
                'total_estimate' => 0,          // set when the shortlist is approved
                'requested_by' => $this->actingUser->id(),
            ]);

            $this->audit->log('REQUEST_CREATED', 'procurement_request', $request->id, null, [
                'request_number' => $request->request_number,
                'request_type' => $request->request_type,
                'product_id' => $request->product_id,
                'product_name' => $request->product_name,
                'quantity' => $request->quantity,
                'priority' => $request->priority,
                'source' => $sourceId === null ? 'manual' : 'forecast',
                $sourceColumn => $sourceId,
            ]);

            return $request;
        });
    }

    private function reorderFields(array $data): array
    {
        /** @var ItemMaster $product */
        $product = ItemMaster::query()->findOrFail($data['product_id']);
        if ($product->status !== null && $product->status !== 'active') {
            throw new ProcurementException("{$product->product_name} is not active in the item master, so it can't be reordered yet.");
        }

        return ['product_id' => $product->product_id, 'product_name' => $product->product_name];
    }

    /** A new item has no item_master row until its first delivery (see NewItemService). */
    private function newItemFields(array $data): array
    {
        $name = trim($data['product_name']);
        $existing = ItemMaster::query()->whereRaw('lower(product_name) = ?', [mb_strtolower($name)])->first(['product_name', 'status']);
        if ($existing) {
            $next = in_array($existing->status, [null, 'active'], true)
                ? 'Create a reorder request for it instead.'
                : 'It is not active yet; once the Inventory owner activates it, create a reorder request.';
            throw new ProcurementException("{$existing->product_name} is already in the item master. {$next}");
        }

        return [
            'product_id' => null,
            'product_name' => $name,
            'category' => $data['category'],
            'brand' => $data['brand'] ?? null,
            'unit_of_measure' => $data['unit_of_measure'],
        ];
    }

    /** Suppliers that declined, timed out or never delivered for this request: excluded from the next top 3. */
    public function excludedSupplierIds(ProcurementRequest $request): array
    {
        return DB::table('po_dispatch_attempts as a')
            ->whereIn('a.po_id', OrderRequests::whereCarries(PurchaseOrder::query(), $request->id)->select('purchase_orders.id'))
            ->whereIn('a.outcome', self::FAILED)
            ->distinct()
            ->pluck('a.supplier_id')
            ->map(fn ($id) => (int) $id)
            ->values()
            ->all();
    }
}
