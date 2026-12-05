<?php

namespace App\Modules\Ocr\Services;

use Illuminate\Support\Facades\DB;

/** Reads (never writes) suppliers, purchase orders, PO lines and goods receipts of the team database. */
class PoLineService
{
    public function suppliers(): array
    {
        return DB::table('suppliers')->orderBy('name')->get(['supplier_id', 'name'])
            ->map(fn ($s) => ['supplier_id' => (int) $s->supplier_id, 'name' => $s->name])->all();
    }

    public function purchaseOrders(int $supplierId): array
    {
        return DB::table('purchase_orders')
            ->where('supplier_id', $supplierId)
            ->whereIn('status', config('ocr.invoiceable_po_status'))
            ->orderByDesc('order_date')
            ->get(['id', 'po_number', 'status', 'total_amount', 'order_date'])
            ->map(fn ($p) => [
                'id' => $p->id,
                'po_number' => $p->po_number,
                'status' => $p->status,
                'total_amount' => $p->total_amount === null ? null : (float) $p->total_amount,
                'order_date' => $p->order_date,
            ])->all();
    }

    /**
     * The lines of one PO with what arrived (goods_receipts) and what was already billed.
     * $excludeInvoiceId leaves one saved invoice out of "already billed" (used when that invoice is re-checked).
     * Rejected invoices never count as billed.
     */
    public function lines(string $poId, ?int $excludeInvoiceId = null): array
    {
        $lines = DB::table('po_lines')->where('po_id', $poId)->orderBy('line_number')
            ->get(['id', 'line_number', 'item_description', 'quantity', 'unit_price', 'product_id']);
        $receipts = DB::table('goods_receipts')->where('po_id', $poId)
            ->get(['po_line_id', 'quantity_received', 'quantity_accepted', 'damaged_qty']);

        $usable = $delivered = $damaged = [];
        foreach ($receipts as $r) {
            $got = (float) ($r->quantity_received ?? 0);
            $bad = (float) ($r->damaged_qty ?? 0);
            // quantity_accepted is the truth (blank = everything received). Damaged goods are never usable,
            // so even if a receipt left accepted = received, the damaged units are taken out.
            $accepted = $r->quantity_accepted === null ? $got : (float) $r->quantity_accepted;
            $good = max(0, min($accepted, $got - $bad));
            $usable[$r->po_line_id] = ($usable[$r->po_line_id] ?? 0) + $good;
            $delivered[$r->po_line_id] = ($delivered[$r->po_line_id] ?? 0) + $got;
            $damaged[$r->po_line_id] = ($damaged[$r->po_line_id] ?? 0) + $bad;
        }

        $billed = [];
        $ids = $lines->pluck('id')->all();
        if ($ids) {
            $billed = DB::table('invoice_line_items as li')
                ->join('invoices as i', 'i.invoice_id', '=', 'li.invoice_id')
                ->whereIn('li.po_line_id', $ids)
                ->where('i.payment_status', '<>', 'rejected')   // a rejected bill was not accepted
                ->when($excludeInvoiceId !== null, fn ($q) => $q->where('li.invoice_id', '<>', $excludeInvoiceId))
                ->groupBy('li.po_line_id')
                ->selectRaw('li.po_line_id as po_line_id, sum(li.quantity) as billed')
                ->pluck('billed', 'po_line_id')->all();
        }

        return $lines->map(fn ($l) => [
            'id' => $l->id,
            'line_number' => (int) $l->line_number,
            'item_description' => $l->item_description,
            'quantity' => (float) $l->quantity,
            'unit_price' => (float) $l->unit_price,
            'product_id' => $l->product_id === null ? null : (int) $l->product_id,
            'received' => (float) ($usable[$l->id] ?? 0),
            'delivered' => (float) ($delivered[$l->id] ?? 0),
            'damaged' => (float) ($damaged[$l->id] ?? 0),
            'billed' => (float) ($billed[$l->id] ?? 0),
        ])->all();
    }
}
