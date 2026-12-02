<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\GoodsReceipt;
use App\Modules\Procurement\Models\ItemMaster;
use App\Modules\Procurement\Models\PoLine;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\NumberGenerator;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Adds a new_item request's product to item_master after its first goods
 * receipt, on a manager's confirm. An item that already exists (same name,
 * brand and unit) is linked instead. Then the product id goes on the request
 * and its PO lines, and the deliveries received so far go into supplier history.
 */
class NewItemService
{
    private const ITEM_COLUMNS = ['product_id', 'sku', 'product_name', 'category', 'brand', 'unit_of_measure', 'selling_price', 'reorder_level', 'status'];

    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly ApprovalRules $rules,
        private readonly NumberGenerator $numbers,
        private readonly ItemMasterWriter $writer,
        private readonly SupplierHistoryRecorder $history,
        private readonly AuditLogger $audit,
    ) {}

    /** What the confirm will do. The SKU is final only once confirmed. */
    public function preview(ProcurementRequest $request): array
    {
        $this->assertPending($request);
        $existing = $this->findExisting($request);

        return [
            'action' => $existing ? 'link' : 'insert',
            'existing' => $existing,
            'item' => $this->fields($request) + ['sku' => $existing ? null : $this->numbers->previewItemSku(), 'status' => ItemMasterWriter::NEW_ITEM_STATUS],
            'can_confirm' => $this->actingUser->hasRole(...ApprovalRules::APPROVER_ROLES),
        ];
    }

    public function confirm(ProcurementRequest $request): array
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        try {
            return DB::transaction(fn () => $this->addOrLink($request->id));
        } catch (UniqueConstraintViolationException) {
            // Someone outside procurement took the SKU in between; nothing was saved.
            throw new ProcurementException('That SKU was just taken by another item. Please try again.');
        }
    }

    private function addOrLink(string $requestId): array
    {
        // Same lock order as ReceiptService (PO, then request), so a receipt
        // saved at the same time is either back-filled here or writes its own row.
        $pos = PurchaseOrder::query()->where('procurement_request_id', $requestId)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($requestId);
        $this->assertPending($request);

        $sku = $this->numbers->itemSku(); // takes the lock that also covers the duplicate check
        $existing = $this->findExisting($request);
        $fields = $this->fields($request);
        $productId = $existing?->product_id
            ?? $this->writer->insertNewItem($sku, $fields['product_name'], $fields['category'], $fields['brand'], $fields['unit_of_measure']);
        $item = $existing ?? ItemMaster::query()->select(self::ITEM_COLUMNS)->findOrFail($productId);

        $request->update(['product_id' => $productId]);
        $lines = PoLine::query()->whereIn('po_id', $pos->keys())->whereNull('product_id')->get()->keyBy('id');
        $lines->each(fn (PoLine $line) => $line->update(['product_id' => $productId]));

        $this->audit->log($existing ? 'ITEM_MASTER_LINKED' : 'ITEM_MASTER_ADDED', 'procurement_request', $request->id, ['product_id' => null], [
            'product_id' => $productId,
            'sku' => $item->sku,
            'product_name' => $item->product_name,
            'category' => $item->category,
            'brand' => $item->brand,
            'unit_of_measure' => $item->unit_of_measure,
            'status' => $item->status,
            'po_line_ids' => $lines->keys()->all(),
        ]);

        // These lines had no product until now, so none of their receipts is in the history yet.
        $historyIds = GoodsReceipt::query()->whereIn('po_line_id', $lines->keys())->orderBy('created_at')->get()
            ->map(fn (GoodsReceipt $r) => $this->history->recordReceipt($pos[$r->po_id], $lines[$r->po_line_id], $r))
            ->filter()->values()->all();

        return ['action' => $existing ? 'linked' : 'inserted', 'item' => $item, 'history_ids' => $historyIds];
    }

    private function assertPending(ProcurementRequest $request): void
    {
        if ($request->request_type !== 'new_item') {
            throw new ProcurementException("{$request->request_number} is a reorder; its product is already in the item master.");
        }
        if ($request->product_id) {
            throw new ProcurementException("{$request->product_name} is already in the item master.");
        }
        $received = GoodsReceipt::query()
            ->whereIn('po_id', PurchaseOrder::query()->select('id')->where('procurement_request_id', $request->id))
            ->exists();
        if (! $received) {
            throw new ProcurementException('A new item is added to the item master after its first delivery is received.');
        }
    }

    /** Same name + brand + unit, ignoring case and outer spaces; no brand only matches no brand. */
    private function findExisting(ProcurementRequest $request): ?ItemMaster
    {
        $query = ItemMaster::query()->select(self::ITEM_COLUMNS);
        foreach (['product_name', 'brand', 'unit_of_measure'] as $column) {
            $query->whereRaw("lower(trim(coalesce({$column}, ''))) = lower(trim(?))", [(string) $request->{$column}]);
        }

        return $query->orderBy('product_id')->first();
    }

    private function fields(ProcurementRequest $request): array
    {
        $clean = fn (?string $v) => trim((string) $v) === '' ? null : trim($v);

        return [
            'product_name' => trim($request->product_name),
            'category' => $clean($request->category),
            'brand' => $clean($request->brand),
            'unit_of_measure' => $clean($request->unit_of_measure),
        ];
    }
}
