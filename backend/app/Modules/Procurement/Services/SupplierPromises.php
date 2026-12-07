<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\PurchaseOrder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * What the supplier is already doing about missing or damaged goods on an order, read from the
 * Accounts module's delivery cases. Read-only: that module owns `delivery_cases` and
 * `delivery_case_commitments`.
 *
 * "You still need" uses it so a manager does not order and pay for goods the supplier is already
 * sending for free.
 */
class SupplierPromises
{
    /** Promises still waiting to be kept. */
    private const LIVE = ['pending', 'accepted', 'partially_fulfilled'];

    /** Promises that bring goods (a collection takes goods away). */
    private const BRINGS_GOODS = ['replacement', 'remaining_delivery'];

    /**
     * Per PO line id: the quantity promised and not yet delivered, when, and the open cases still
     * waiting for the supplier's answer.
     *
     * @return array<string, array{promised: float, dates: array<int, string>, cases: array<int, string>, asking: array<int, string>}>
     */
    public function forOrder(PurchaseOrder $po): array
    {
        try {
            $cases = DB::table('delivery_cases')->where('po_id', $po->id)->where('status', '!=', 'closed')
                ->get(['case_id', 'case_number', 'po_line_id']);
            if ($cases->isEmpty()) {
                return [];
            }

            $promises = DB::table('delivery_case_commitments')->whereIn('case_id', $cases->pluck('case_id'))
                ->whereIn('kind', self::BRINGS_GOODS)->whereIn('status', self::LIVE)
                ->get(['case_id', 'quantity_promised', 'quantity_fulfilled', 'promised_date'])
                ->groupBy('case_id');
        } catch (Throwable $e) {
            // Accounts' tables missing or changed: say nothing rather than break the delivery screen.
            Log::warning('[procurement] supplier promises not read for '.$po->po_number.': '.$e->getMessage());

            return [];
        }

        $out = [];
        foreach ($cases as $case) {
            $line = $out[$case->po_line_id] ??= ['promised' => 0.0, 'dates' => [], 'cases' => [], 'asking' => []];
            $mine = $promises->get($case->case_id, collect());
            if ($mine->isEmpty()) {
                $line['asking'][] = $case->case_number;   // no answer recorded yet
            } else {
                $line['cases'][] = $case->case_number;
                foreach ($mine as $p) {
                    $line['promised'] += max(0, (float) $p->quantity_promised - (float) $p->quantity_fulfilled);
                    if ($p->promised_date) {
                        $line['dates'][] = substr((string) $p->promised_date, 0, 10);
                    }
                }
            }
            $out[$case->po_line_id] = $line;
        }

        return $out;
    }
}
