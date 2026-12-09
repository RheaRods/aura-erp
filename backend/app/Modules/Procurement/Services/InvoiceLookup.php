<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\PurchaseOrder;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Invoices linked to a PO, with the match result the Accounts / Invoices module
 * saved (ordered ↔ received ↔ billed). Read-only: that module owns `invoices`
 * and `invoice_line_items`, and it alone links and matches them.
 */
class InvoiceLookup
{
    /** Worst first: one problem invoice must not hide behind a matched one. */
    private const WORST_FIRST = "case match_status when 'mismatch' then 1 when 'needs_review' then 2 when 'not_matched' then 3 else 4 end";

    /** Accounts said no to it: nothing left to look at, so it comes last and never warns. */
    private const REJECTED = "case when payment_status = 'rejected' then 1 else 0 end";

    /** For PO lists: the worst match_status among the PO's invoices that aren't rejected, or null if it has none. */
    public static function worstStatus(): Builder
    {
        return DB::table('invoices')->select('match_status')
            ->whereColumn('invoices.purchase_order_id', 'purchase_orders.id')
            ->whereRaw(self::REJECTED.' = 0')
            ->orderByRaw(self::WORST_FIRST)->limit(1);
    }

    /** @return array<int, array<string, mixed>> */
    public function forOrder(PurchaseOrder $po): array
    {
        $invoices = DB::table('invoices')->where('purchase_order_id', $po->id)->orderByRaw(self::REJECTED)->orderByRaw(self::WORST_FIRST)->orderBy('invoice_id')
            ->get(['invoice_id', 'invoice_number', 'invoice_date', 'due_date', 'grand_total', 'total_amount', 'match_status', 'match_note', 'payment_status']);
        if ($invoices->isEmpty()) {
            return [];
        }

        $billed = DB::table('invoice_line_items')->whereIn('invoice_id', $invoices->pluck('invoice_id'))->orderBy('line_number')->orderBy('line_id')
            ->get(['line_id', 'invoice_id', 'item_name', 'quantity', 'unit_cost', 'po_line_id', 'po_quantity', 'received_quantity', 'po_rate', 'match_status', 'match_note'])
            ->groupBy('invoice_id');
        $ordered = $po->lines->keyBy('id');
        $number = fn ($v) => $v === null ? null : (float) $v;

        return $invoices->map(fn ($i) => [
            'id' => $i->invoice_id,
            'number' => $i->invoice_number,
            'date' => $i->invoice_date,
            'due_date' => $i->due_date,
            'total' => $number($i->grand_total ?? $i->total_amount),
            'match_status' => $i->match_status,
            'match_note' => $i->match_note,
            'payment_status' => $i->payment_status,
            'lines' => $billed->get($i->invoice_id, collect())->map(function ($l) use ($ordered, $number) {
                $line = $ordered->get($l->po_line_id); // until it is matched, show the PO's own figures

                return [
                    'id' => $l->line_id,
                    'item' => $l->item_name ?? $line?->item_description,
                    'billed_quantity' => $number($l->quantity),
                    'billed_rate' => $number($l->unit_cost),
                    'ordered_quantity' => $number($l->po_quantity ?? $line?->quantity),
                    'received_quantity' => $number($l->received_quantity ?? $line?->received_quantity),
                    'ordered_rate' => $number($l->po_rate ?? $line?->unit_price),
                    'match_status' => $l->match_status,
                    'match_note' => $l->match_note,
                ];
            })->values()->all(),
        ])->all();
    }
}
