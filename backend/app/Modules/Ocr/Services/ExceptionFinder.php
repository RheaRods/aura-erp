<?php

namespace App\Modules\Ocr\Services;

use Illuminate\Support\Facades\DB;

/**
 * Works out WHY a bill is on hold, line by line, instead of showing one general warning.
 *
 * It separates the two reasons a delivery can go wrong:
 *   damaged - the goods arrived but some failed inspection (goods_receipts.damaged_qty)
 *   short   - the supplier did not deliver the whole ordered quantity
 *
 * Rules kept here (the same ones ThreeWayMatcher uses, so the screens agree):
 *   - every goods receipt of the PO line counts, not only the newest one
 *   - damaged units are never usable, so they are taken out of the accepted quantity
 *   - missing units are never treated as received
 *   - earlier invoices count, so the same received quantity cannot be billed twice
 *   - billing MORE than was ordered is over-billing, which is a different problem from a short delivery
 *   - billing LESS than was accepted may simply be a partial invoice, not a mistake
 *
 * Nothing here is written. The exceptions exist as soon as the warehouse records the receipt, so the Deliveries
 * screen shows them even when no bill has arrived yet.
 */
class ExceptionFinder
{
    public function __construct(private ToleranceService $tolerance)
    {
    }

    /** Line-by-line reasons for one saved bill, for the matching screen. */
    public function forInvoice(int $invoiceId): array
    {
        $invoice = DB::table('invoices as i')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'i.purchase_order_id')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'i.supplier_id')
            ->where('i.invoice_id', $invoiceId)
            ->first(['i.invoice_id', 'i.invoice_number', 'i.purchase_order_id', 'i.supplier_id', 'i.payment_status',
                'p.po_number', 'p.supplier_id as po_supplier_id', 'p.expected_delivery', 's.name as supplier_name']);

        if (! $invoice) {
            return ['invoice_id' => $invoiceId, 'lines' => [], 'problems' => ['This bill was not found.']];
        }
        if ($invoice->purchase_order_id === null) {
            return [
                'invoice_id' => $invoiceId, 'po_number' => null, 'lines' => [],
                'problems' => ['This bill is not linked to a purchase order yet, so it cannot be checked. Choose the PO on the bill.'],
            ];
        }

        $problems = [];
        // the supplier on the bill must be the supplier on the PO
        if ($invoice->po_supplier_id !== null && (int) $invoice->po_supplier_id !== (int) $invoice->supplier_id) {
            $problems[] = 'The supplier on this bill is not the supplier on '.$invoice->po_number.'. Check before going further.';
        }

        $billed = DB::table('invoice_line_items')->where('invoice_id', $invoiceId)
            ->get(['line_id', 'po_line_id', 'item_name', 'quantity', 'match_status']);

        $lines = $this->linesOf($invoice->purchase_order_id, $invoiceId);
        $byId = [];
        foreach ($lines as $l) {
            $byId[$l['po_line_id']] = $l;
        }

        $out = [];
        foreach ($billed as $b) {
            if ($b->po_line_id === null || ! isset($byId[$b->po_line_id])) {
                $out[] = ['po_line_id' => null, 'item_name' => $b->item_name, 'exceptions' => ['not_on_po'],
                    'note' => 'This row is not on the purchase order.', 'quantity_invoiced' => (float) $b->quantity];

                continue;
            }
            $line = $byId[$b->po_line_id];
            $line['quantity_invoiced_this_bill'] = (float) $b->quantity;
            $out[] = $this->describe($line);
            unset($byId[$b->po_line_id]);
        }

        // PO lines with a problem that this bill did not mention are still worth showing
        foreach ($byId as $line) {
            $d = $this->describe($line);
            if ($d['exceptions']) {
                $d['not_on_this_bill'] = true;
                $out[] = $d;
            }
        }

        return [
            'invoice_id' => $invoiceId,
            'invoice_number' => $invoice->invoice_number,
            'po_number' => $invoice->po_number,
            'supplier' => $invoice->supplier_name,
            'expected_delivery' => $invoice->expected_delivery,
            'payment_status' => $invoice->payment_status,
            'problems' => $problems,
            'lines' => $out,
        ];
    }

    /**
     * Every PO line that has a problem right now, whether or not a bill has arrived.
     * This is what the Deliveries screen lists, so damage and shortages show up as soon as the GRN is recorded.
     */
    public function openProblems(): array
    {
        $poIds = DB::table('purchase_orders')
            ->whereIn('status', config('ocr.exception_po_status'))
            ->pluck('id')->all();
        if (! $poIds) {
            return [];
        }

        $out = [];
        foreach ($this->linesOf($poIds) as $line) {
            $d = $this->describe($line);
            if ($d['exceptions']) {
                $out[] = $d;
            }
        }

        return $out;
    }

    // ------------------------------------------------------------------

    /**
     * The numbers for every line of one PO (or many POs), adding up ALL its goods receipts and ALL its invoices.
     * $excludeInvoiceId leaves one bill out of "already billed", used when that bill is the one being looked at.
     */
    private function linesOf(string|array $poId, ?int $excludeInvoiceId = null): array
    {
        $poIds = is_array($poId) ? $poId : [$poId];

        $lines = DB::table('po_lines as l')
            ->join('purchase_orders as p', 'p.id', '=', 'l.po_id')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'p.supplier_id')
            ->whereIn('l.po_id', $poIds)
            ->orderBy('p.po_number')->orderBy('l.line_number')
            ->get(['l.id', 'l.po_id', 'l.line_number', 'l.item_description', 'l.quantity', 'l.unit_price',
                'l.product_id', 'p.po_number', 'p.expected_delivery', 'p.status as po_status',
                'p.supplier_id', 's.name as supplier_name', 's.email as supplier_email']);
        if ($lines->isEmpty()) {
            return [];
        }
        $ids = $lines->pluck('id')->all();

        // every goods receipt of these lines
        $receipts = DB::table('goods_receipts')->whereIn('po_line_id', $ids)
            ->orderBy('received_date')
            ->get(['id', 'po_line_id', 'quantity_received', 'quantity_accepted', 'damaged_qty', 'condition',
                'wrong_brand', 'received_date', 'notes']);

        $got = [];
        foreach ($receipts as $r) {
            $delivered = (float) ($r->quantity_received ?? 0);
            $bad = (float) ($r->damaged_qty ?? 0);
            // quantity_accepted is the truth when it is filled in; damaged units are never usable either way
            $accepted = $r->quantity_accepted === null ? $delivered : (float) $r->quantity_accepted;
            $good = max(0, min($accepted, $delivered - $bad));
            $k = $r->po_line_id;
            $got[$k]['delivered'] = ($got[$k]['delivered'] ?? 0) + $delivered;
            $got[$k]['damaged'] = ($got[$k]['damaged'] ?? 0) + $bad;
            $got[$k]['accepted'] = ($got[$k]['accepted'] ?? 0) + $good;
            $got[$k]['receipts'][] = ['id' => $r->id, 'date' => $r->received_date, 'received' => $delivered,
                'accepted' => $good, 'damaged' => $bad, 'condition' => $r->condition,
                'wrong_brand' => (bool) $r->wrong_brand, 'notes' => $r->notes];
        }

        // everything billed on bills that were not rejected
        $billed = DB::table('invoice_line_items as li')
            ->join('invoices as i', 'i.invoice_id', '=', 'li.invoice_id')
            ->whereIn('li.po_line_id', $ids)
            ->where('i.payment_status', '<>', 'rejected')
            ->when($excludeInvoiceId !== null, fn ($q) => $q->where('li.invoice_id', '<>', $excludeInvoiceId))
            ->groupBy('li.po_line_id')
            ->selectRaw('li.po_line_id as po_line_id, sum(li.quantity) as billed, count(distinct li.invoice_id) as bills')
            ->get()->keyBy('po_line_id');

        // damaged units already resolved, so a case that is finished stops being shown
        $cleared = DB::table('blocked_stock')->whereIn('po_line_id', $ids)
            ->selectRaw('po_line_id, sum(quantity_cleared) as cleared')->groupBy('po_line_id')->pluck('cleared', 'po_line_id');

        // open cases, so the same problem is never raised twice
        $cases = DB::table('delivery_cases')->whereIn('po_line_id', $ids)->where('status', '<>', 'closed')
            ->get(['case_id', 'case_number', 'case_type', 'status', 'po_line_id']);

        return $lines->map(function ($l) use ($got, $billed, $cases, $cleared) {
            $g = $got[$l->id] ?? [];
            $open = [];
            foreach ($cases as $c) {
                if ($c->po_line_id === $l->id) {
                    $open[$c->case_type] = ['case_id' => (int) $c->case_id, 'case_number' => $c->case_number, 'status' => $c->status];
                }
            }

            return [
                'po_id' => $l->po_id,
                'po_line_id' => $l->id,
                'po_number' => $l->po_number,
                'po_status' => $l->po_status,
                'line_number' => (int) $l->line_number,
                'item_name' => $l->item_description,
                'product_id' => $l->product_id === null ? null : (int) $l->product_id,
                'supplier_id' => $l->supplier_id === null ? null : (int) $l->supplier_id,
                'supplier' => $l->supplier_name,
                'supplier_email' => $l->supplier_email,
                'expected_delivery' => $l->expected_delivery,
                'unit_price' => $l->unit_price === null ? null : (float) $l->unit_price,
                'quantity_ordered' => (float) $l->quantity,
                'quantity_received' => (float) ($g['delivered'] ?? 0),
                'quantity_accepted' => (float) ($g['accepted'] ?? 0),
                'quantity_damaged' => (float) ($g['damaged'] ?? 0),
                'damaged_cleared' => (float) ($cleared[$l->id] ?? 0),
                'quantity_invoiced' => (float) ($billed[$l->id]->billed ?? 0),
                'invoice_count' => (int) ($billed[$l->id]->bills ?? 0),
                'receipts' => $g['receipts'] ?? [],
                'open_cases' => $open,
            ];
        })->all();
    }

    /** Turns one line's numbers into the reasons a person should see. */
    private function describe(array $l): array
    {
        $ordered = $l['quantity_ordered'];
        $received = $l['quantity_received'];
        $damaged = max(0, $l['quantity_damaged'] - $l['damaged_cleared']);
        $outstanding = max(0, $ordered - $received);
        $billedTotal = $l['quantity_invoiced'] + ($l['quantity_invoiced_this_bill'] ?? 0);

        $tolerance = $this->tolerance->forLine($l['product_id'], $ordered);
        $withinTolerance = $outstanding > 0 && $outstanding <= $tolerance['units'] + 0.0005;

        $exceptions = [];
        $notes = [];

        if ($damaged > 0) {
            $exceptions[] = 'damaged';
            $notes[] = self::n($damaged).' of '.self::n($received).' received failed inspection and were kept apart. '
                .'They are not stock and cannot be sold.';
        }
        if ($outstanding > 0 && ! $withinTolerance) {
            $exceptions[] = 'short';
            $notes[] = $received <= 0
                ? 'Nothing has been received for this line yet, so there is no goods receipt to check the bill against.'
                : self::n($received).' of '.self::n($ordered).' arrived. '.self::n($outstanding).' is still outstanding.';
        } elseif ($withinTolerance) {
            $notes[] = self::n($outstanding).' short, inside the allowed '.$tolerance['label']
                .'. No follow-up is needed, and the missing unit is still not stock.';
        }
        if ($billedTotal > $ordered + 0.0005) {
            $exceptions[] = 'over_billed';
            $notes[] = 'Billed '.self::n($billedTotal).' against '.self::n($ordered).' ordered. '
                .'This is over-billing, not a short delivery.';
        } elseif ($billedTotal > $l['quantity_accepted'] + 0.0005 && $l['quantity_accepted'] > 0) {
            $notes[] = 'Billed '.self::n($billedTotal).' but only '.self::n($l['quantity_accepted']).' has been accepted so far.';
        } elseif (($l['quantity_invoiced_this_bill'] ?? 0) > 0 && $billedTotal < $l['quantity_accepted'] - 0.0005) {
            $notes[] = 'Billed less than was accepted. This may simply be a part bill.';
        }

        return [
            'po_id' => $l['po_id'],
            'po_line_id' => $l['po_line_id'],
            'po_number' => $l['po_number'],
            'item_name' => $l['item_name'],
            'product_id' => $l['product_id'],
            'supplier_id' => $l['supplier_id'],
            'supplier' => $l['supplier'],
            'supplier_email' => $l['supplier_email'],
            'expected_delivery' => $l['expected_delivery'],
            'unit_price' => $l['unit_price'],
            'quantity_ordered' => $ordered,
            'quantity_received' => $received,
            'quantity_accepted' => $l['quantity_accepted'],
            'quantity_damaged' => $damaged,
            'quantity_outstanding' => $outstanding,
            'quantity_invoiced' => $billedTotal,
            'no_receipt' => $received <= 0,
            'within_tolerance' => $withinTolerance,
            'tolerance' => $tolerance,
            'receipts' => $l['receipts'],
            'open_cases' => $l['open_cases'],
            'exceptions' => $exceptions,
            'note' => $notes ? implode(' ', $notes) : null,
        ];
    }

    private static function n(float $v): string
    {
        return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.');
    }
}