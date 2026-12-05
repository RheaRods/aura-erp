<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Turns an accepted goods receipt into stock.
 *
 * ONE place writes stock_ledger, so there is one answer to "how much do we have". It is called when goods are
 * RECEIVED AND ACCEPTED, never when a bill is paid: stock is a physical fact and payment is a financial one.
 *
 * What it guarantees:
 *   - a receipt posts stock exactly once, enforced by the unique key on stock_postings.goods_receipt_id,
 *     so a double click, a retry or a replayed request cannot double the stock
 *   - only ACCEPTED units are posted. Damaged units never become stock
 *   - a corrected receipt posts the difference as a new movement; nothing in the ledger is ever rewritten
 *   - it is safe to call again at any time: if nothing changed, it does nothing and says so
 *
 * Ownership: this file is new and belongs to no module yet. It was prepared by the Invoices/OCR module for
 * Procurement to call. Procurement or Inventory should take ownership of it once it is in use.
 *
 * It is OFF until config('stock.post_on_receipt') is true, so adding the file changes nothing by itself.
 */
class StockPostingService
{
    public function enabled(): bool
    {
        return (bool) config('stock.post_on_receipt', false);
    }

    /**
     * Posts the accepted quantity of one goods receipt.
     *
     * Returns ['posted' => float, 'skipped' => ?string, 'ledger_id' => ?int, 'stock' => ?float, 'blocked' => int].
     * It never throws for a business reason (no product, nothing to post): it says why in 'skipped', so a
     * goods receipt is never blocked from being saved by a stock problem.
     */
    public function postReceipt(string $goodsReceiptId, ?string $actor = null): array
    {
        $none = ['posted' => 0.0, 'skipped' => null, 'ledger_id' => null, 'stock' => null, 'blocked' => 0];

        if (! $this->enabled()) {
            return $none + ['skipped' => 'Stock posting is switched off (config stock.post_on_receipt).'];
        }
        if ($this->invoicePostingAlsoOn()) {
            // both on would double the stock, so refuse rather than quietly double-count
            Log::error('[stock] BOTH stock.post_on_receipt and ocr.stock_on_payment are on. Nothing posted.');

            return $none + ['skipped' => 'Stock would be counted twice: OCR_STOCK_ON_PAYMENT is still on. Turn it off first.'];
        }

        $r = DB::table('goods_receipts as g')
            ->leftJoin('po_lines as l', 'l.id', '=', 'g.po_line_id')
            ->where('g.id', $goodsReceiptId)
            ->first(['g.id', 'g.po_id', 'g.po_line_id', 'g.quantity_received', 'g.quantity_accepted',
                'g.damaged_qty', 'g.wrong_brand', 'g.notes', 'l.product_id', 'l.item_description', 'l.unit_price']);

        if (! $r) {
            return $none + ['skipped' => 'That goods receipt was not found.'];
        }

        $accepted = $this->acceptedOf($r);
        $damaged = (float) ($r->damaged_qty ?? 0);

        if ($r->product_id === null) {
            // A line with no product cannot move stock. Common for a brand new item that is not in
            // item_master yet. Creating products is the Inventory module's job, not this one's.
            return $none + ['skipped' => 'This order line has no product in the item master, so stock cannot be posted. Add the product first.'];
        }

        return DB::transaction(function () use ($r, $accepted, $damaged, $actor, $none) {
            // lock the posting row for this receipt, so two requests cannot both decide to post
            $existing = DB::table('stock_postings')->where('goods_receipt_id', $r->id)->lockForUpdate()->first();
            $already = $existing ? (float) $existing->quantity_posted : 0.0;
            $delta = round($accepted - $already, 4);

            $blocked = $this->blockDamaged($r, $damaged);

            if (abs($delta) < 0.0005) {
                $this->remember($r, $existing, $already, $damaged, null, $actor);

                return $none + ['skipped' => $existing ? 'Already posted. Nothing changed.' : 'Nothing accepted on this receipt.',
                    'blocked' => $blocked];
            }

            $productId = (int) $r->product_id;
            $last = DB::table('stock_ledger')->where('product_id', $productId)
                ->orderByDesc('ledger_id')->lockForUpdate()->value('current_stock');
            $now = (float) ($last ?? 0) + $delta;

            if ($now < 0) {
                throw new RuntimeException('Posting this receipt would make stock negative for product '.$productId.'.');
            }

            $ledgerId = (int) DB::table('stock_ledger')->insertGetId([
                'product_id' => $productId,
                'transaction_type' => $delta > 0 ? config('stock.receipt_type', 'RESTOCK') : config('stock.correction_type', 'RESTOCK'),
                'qty' => (int) round($delta),
                'current_stock' => (int) round($now),
                'batch_number' => null,
                'transaction_date' => now()->toDateTimeString(),
                'reference_id' => null,          // goods_receipts.id is a uuid and this column is an integer
                'remarks' => $this->remark($r, $delta, $already),
            ], 'ledger_id');

            $this->remember($r, $existing, $accepted, $damaged, ['ledger_id' => $ledgerId, 'qty' => $delta, 'at' => now()->toDateTimeString()], $actor);

            return ['posted' => $delta, 'skipped' => null, 'ledger_id' => $ledgerId, 'stock' => $now, 'blocked' => $blocked];
        });
    }

    /** Posts every receipt of one purchase order that has not been posted yet. Safe to call repeatedly. */
    public function postPurchaseOrder(string $poId, ?string $actor = null): array
    {
        $out = [];
        foreach (DB::table('goods_receipts')->where('po_id', $poId)->orderBy('received_date')->pluck('id') as $id) {
            $out[(string) $id] = $this->postReceipt((string) $id, $actor);
        }

        return $out;
    }

    /** What has and has not been posted, for checking. Writes nothing. */
    public function report(?string $poId = null): array
    {
        $rows = DB::table('goods_receipts as g')
            ->leftJoin('stock_postings as p', 'p.goods_receipt_id', '=', 'g.id')
            ->leftJoin('po_lines as l', 'l.id', '=', 'g.po_line_id')
            ->leftJoin('purchase_orders as o', 'o.id', '=', 'g.po_id')
            ->when($poId, fn ($q) => $q->where('g.po_id', $poId))
            ->orderBy('g.received_date')
            ->get(['g.id', 'g.received_date', 'g.quantity_received', 'g.quantity_accepted', 'g.damaged_qty',
                'l.item_description', 'l.product_id', 'o.po_number', 'p.quantity_posted']);

        return $rows->map(fn ($r) => [
            'goods_receipt_id' => $r->id,
            'po_number' => $r->po_number,
            'item' => $r->item_description,
            'product_id' => $r->product_id,
            'received_on' => $r->received_date,
            'received' => (float) ($r->quantity_received ?? 0),
            'accepted' => $this->acceptedOf($r),
            'damaged' => (float) ($r->damaged_qty ?? 0),
            'posted' => $r->quantity_posted === null ? null : (float) $r->quantity_posted,
            'to_post' => round($this->acceptedOf($r) - (float) ($r->quantity_posted ?? 0), 4),
        ])->all();
    }

    // ------------------------------------------------------------------

    /**
     * Accepted means usable. quantity_accepted is the truth when the warehouse filled it in; damaged units
     * are taken out either way, so a damaged unit can never be counted as stock.
     */
    private function acceptedOf(object $r): float
    {
        $received = (float) ($r->quantity_received ?? 0);
        $damaged = (float) ($r->damaged_qty ?? 0);
        $accepted = $r->quantity_accepted === null ? $received : (float) $r->quantity_accepted;

        return max(0.0, min($accepted, $received - $damaged));
    }

    /** Damaged units go to blocked_stock, never to the ledger. Does nothing if that module is not installed. */
    private function blockDamaged(object $r, float $damaged): int
    {
        if ($damaged <= 0 || ! class_exists(\App\Modules\Ocr\Services\BlockedStockService::class)) {
            return 0;
        }
        try {
            $po = DB::table('purchase_orders')->where('id', $r->po_id)->first(['supplier_id']);
            $made = app(\App\Modules\Ocr\Services\BlockedStockService::class)->blockForLine([
                'po_id' => $r->po_id,
                'po_line_id' => $r->po_line_id,
                'supplier_id' => $po?->supplier_id,
                'product_id' => $r->product_id,
                'item_name' => $r->item_description ?? 'Unknown item',
                'unit_price' => $r->unit_price ?? null,
                'receipts' => [['id' => $r->id, 'damaged' => $damaged, 'wrong_brand' => (bool) ($r->wrong_brand ?? false), 'notes' => $r->notes ?? null]],
            ], null);

            return count($made);
        } catch (\Throwable $e) {
            // quarantining must never stop the good units from being posted
            Log::warning('[stock] could not record blocked stock for receipt '.$r->id.': '.$e->getMessage());

            return 0;
        }
    }

    private function remark(object $r, float $delta, float $already): string
    {
        $what = $already > 0 ? 'Correction to goods received' : 'Goods received and accepted';

        return $what.' - '.($r->item_description ?? 'item').' (receipt '.substr((string) $r->id, 0, 8).')';
    }

    /** Keeps the link between the receipt and the movements it caused. */
    private function remember(object $r, ?object $existing, float $posted, float $damaged, ?array $movement, ?string $actor): void
    {
        $moves = $existing ? (json_decode((string) $existing->movements, true) ?: []) : [];
        if ($movement) {
            $moves[] = $movement;
        }
        $row = [
            'po_id' => $r->po_id,
            'po_line_id' => $r->po_line_id,
            'product_id' => $r->product_id,
            'quantity_posted' => $posted,
            'quantity_damaged' => $damaged,
            'movements' => json_encode($moves),
            'posted_by' => $actor,
            'updated_at' => now()->toDateTimeString(),
        ];
        if ($existing) {
            DB::table('stock_postings')->where('posting_id', $existing->posting_id)->update($row);
        } else {
            DB::table('stock_postings')->insert($row + ['goods_receipt_id' => $r->id, 'created_at' => now()->toDateTimeString()]);
        }
    }

    /** True while the Invoices module is still adding stock when a bill is paid. */
    private function invoicePostingAlsoOn(): bool
    {
        return (bool) config('ocr.stock_on_payment', false);
    }
}