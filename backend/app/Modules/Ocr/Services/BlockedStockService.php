<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Goods that arrived but failed inspection.
 *
 * They are kept in blocked_stock and NOWHERE else. This class never writes to stock_ledger, item_master or
 * inventory, so rejected goods can never be sold, counted as available, or valued as stock. They leave this
 * table only when somebody records what happened to them: the supplier collected them, they went back, or
 * they were written off.
 *
 * Good goods are not touched here at all. They keep going into stock_ledger when the bill is paid
 * (InvoiceService::addStock), which is the only place stock is added.
 */
class BlockedStockService
{
    /** Everything still being held, newest first, with the PO and supplier names. */
    public function all(bool $onlyOpen = false): array
    {
        return DB::table('blocked_stock as b')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'b.po_id')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'b.supplier_id')
            ->leftJoin('delivery_cases as c', 'c.case_id', '=', 'b.case_id')
            ->when($onlyOpen, fn ($q) => $q->where('b.status', 'blocked'))
            ->orderByDesc('b.blocked_id')
            ->get(['b.*', 'p.po_number', 's.name as supplier_name', 'c.case_number'])
            ->map(fn ($r) => $this->shape($r))->all();
    }

    public function forCase(int $caseId): array
    {
        return DB::table('blocked_stock as b')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'b.po_id')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'b.supplier_id')
            ->where('b.case_id', $caseId)->orderBy('b.blocked_id')
            ->get(['b.*', 'p.po_number', 's.name as supplier_name'])
            ->map(fn ($r) => $this->shape($r))->all();
    }

    /** What is being held in total, for the card on the Invoices screen. */
    public function summary(): array
    {
        $row = DB::table('blocked_stock')->where('status', 'blocked')
            ->selectRaw('coalesce(sum(quantity - quantity_cleared), 0) as units, count(*) as rows')->first();
        $value = DB::table('blocked_stock')->where('status', 'blocked')
            ->selectRaw('coalesce(sum((quantity - quantity_cleared) * coalesce(unit_price, 0)), 0) as v')->value('v');

        return ['units' => (float) $row->units, 'rows' => (int) $row->rows, 'value' => (float) $value];
    }

    /**
     * Records the damaged units of one PO line as blocked stock, one row per goods receipt that found damage.
     * Called when a damaged-goods case is opened, and again when the receipt is posted to stock. Running it
     * twice adds nothing: the receipt is already there, so the existing hold is reused and kept up to date.
     */
    public function blockForLine(array $line, ?int $caseId): array
    {
        $made = [];
        foreach ($line['receipts'] as $r) {
            $bad = (float) ($r['damaged'] ?? 0);
            $exists = DB::table('blocked_stock')
                ->where('goods_receipt_id', $r['id'])->where('po_line_id', $line['po_line_id'])
                ->where('reason', $this->reasonFor($r))->first();
            if ($bad <= 0) {
                // The receipt now says nothing was damaged. A hold cannot be emptied, only settled by a
                // person recording what happened to the goods, so it is flagged rather than changed.
                if ($exists && $exists->status === 'blocked') {
                    Log::warning('[blocked-stock] hold '.$exists->blocked_id.' holds '.$exists->quantity
                        .' but the receipt now shows nothing damaged. Someone should settle or remove it.');
                }

                continue;
            }
            if ($exists) {
                if ($exists->case_id === null && $caseId !== null) {
                    DB::table('blocked_stock')->where('blocked_id', $exists->blocked_id)
                        ->update(['case_id' => $caseId, 'updated_at' => now()->toDateTimeString()]);
                }
                $this->syncQuantity($exists, $bad);
                $made[] = (int) $exists->blocked_id;

                continue;
            }
            $made[] = (int) DB::table('blocked_stock')->insertGetId([
                'case_id' => $caseId,
                'po_id' => $line['po_id'],
                'po_line_id' => $line['po_line_id'],
                'goods_receipt_id' => $r['id'],
                'supplier_id' => $line['supplier_id'],
                'product_id' => $line['product_id'],
                'item_name' => $line['item_name'],
                'quantity' => $bad,
                'unit_price' => $line['unit_price'],
                'reason' => $this->reasonFor($r),
                'status' => 'blocked',
                'notes' => $r['notes'] ?? null,
                'created_at' => now()->toDateTimeString(),
                'updated_at' => now()->toDateTimeString(),
            ], 'blocked_id');
        }

        return $made;
    }

    /**
     * Keeps the held quantity in step with the goods receipt when somebody corrects it afterwards.
     *
     * Only an untouched hold is changed. Once any of the units have been collected, returned, scrapped or
     * written off, the record is history and is left exactly as it is: editing it would contradict what was
     * physically done with the goods. A correction that would drop the hold below what has already been
     * cleared is refused for the same reason. Neither case throws, because this runs inside goods receiving
     * and a disagreement about damaged units must never stop a delivery from being recorded. Both are
     * written to the log instead, for a person to settle.
     */
    private function syncQuantity(object $existing, float $damaged): void
    {
        $held = (float) $existing->quantity;
        if (abs($held - $damaged) < 0.0005) {
            return;
        }
        if ($existing->status !== 'blocked') {
            Log::warning('[blocked-stock] hold '.$existing->blocked_id.' is already "'.$existing->status
                .'", so it stays at '.$held.' even though the receipt now shows '.$damaged.' damaged.');

            return;
        }
        $cleared = (float) $existing->quantity_cleared;
        if ($damaged < $cleared - 0.0005) {
            Log::warning('[blocked-stock] hold '.$existing->blocked_id.' already has '.$cleared
                .' cleared, so it stays at '.$held.' rather than dropping to '.$damaged.'.');

            return;
        }

        DB::table('blocked_stock')->where('blocked_id', $existing->blocked_id)->update([
            'quantity' => $damaged,
            'updated_at' => now()->toDateTimeString(),
        ]);
    }

    private function reasonFor(array $receipt): string
    {
        return ! empty($receipt['wrong_brand']) ? 'wrong_brand' : 'damaged';
    }

    /**
     * Records what actually happened to blocked goods: the supplier collected them, they went back, or they
     * were written off. Only this moves them out of being held, and they never become usable stock.
     */
    public function clear(int $blockedId, float $quantity, string $status, ?string $notes, ?string $by): array
    {
        $row = DB::table('blocked_stock')->where('blocked_id', $blockedId)->first();
        if (! $row) {
            throw new OcrException('That blocked-stock record was not found.', 404);
        }
        $left = (float) $row->quantity - (float) $row->quantity_cleared;
        if ($quantity <= 0 || $quantity > $left + 0.0005) {
            throw new OcrException('Enter a number between 0 and '.rtrim(rtrim(number_format($left, 2, '.', ''), '0'), '.').'.');
        }
        $cleared = (float) $row->quantity_cleared + $quantity;
        $done = $cleared >= (float) $row->quantity - 0.0005;

        DB::table('blocked_stock')->where('blocked_id', $blockedId)->update([
            'quantity_cleared' => $cleared,
            'status' => $done ? $status : 'blocked',
            'notes' => $notes ?: $row->notes,
            'cleared_at' => $done ? now()->toDateTimeString() : null,
            'cleared_by' => $by,
            'updated_at' => now()->toDateTimeString(),
        ]);

        return $this->forCase((int) $row->case_id);
    }

    private function shape(object $r): array
    {
        return [
            'blocked_id' => (int) $r->blocked_id,
            'case_id' => $r->case_id === null ? null : (int) $r->case_id,
            'case_number' => $r->case_number ?? null,
            'po_number' => $r->po_number ?? null,
            'supplier' => $r->supplier_name ?? null,
            'item_name' => $r->item_name,
            'quantity' => (float) $r->quantity,
            'quantity_cleared' => (float) $r->quantity_cleared,
            'quantity_left' => (float) $r->quantity - (float) $r->quantity_cleared,
            'unit_price' => $r->unit_price === null ? null : (float) $r->unit_price,
            'value' => $r->unit_price === null ? null : round(((float) $r->quantity - (float) $r->quantity_cleared) * (float) $r->unit_price, 2),
            'reason' => $r->reason,
            'status' => $r->status,
            'notes' => $r->notes,
            'cleared_at' => $r->cleared_at,
            'cleared_by' => $r->cleared_by,
            'created_at' => $r->created_at,
        ];
    }
}