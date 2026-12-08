<?php

namespace App\Modules\Ocr\Services;

use Illuminate\Support\Facades\DB;

/**
 * The four cards under the payment bar on the Invoices screen. Reading only, no writing.
 * Every number comes from the same place the Deliveries screen uses, so the two always agree.
 */
class DeliverySummaryService
{
    public function __construct(
        private ExceptionFinder $finder,
        private BlockedStockService $blocked,
    ) {
    }

    public function get(): array
    {
        $problems = $this->finder->openProblems();

        return [
            'damaged' => $this->damaged($problems),
            'not_received' => $this->notReceived($problems),
            'returns_pending' => $this->blocked->summary(),
            'open_cases' => (int) DB::table('delivery_cases')->where('status', '<>', 'closed')->count(),
        ];
    }

    /** Units that failed inspection and are still unresolved, and how many order lines they are on. */
    private function damaged(array $problems): array
    {
        $units = 0.0;
        $lines = 0;
        $withCase = 0;
        foreach ($problems as $p) {
            if (! in_array('damaged', $p['exceptions'], true)) {
                continue;
            }
            $units += $p['quantity_damaged'];
            $lines++;
            if (isset($p['open_cases']['damaged'])) {
                $withCase++;
            }
        }

        return ['units' => $units, 'lines' => $lines, 'with_case' => $withCase, 'trend' => $this->damagedTrend()];
    }

    /** Damaged units per week over the last 6 weeks, oldest first, for the small graph. */
    private function damagedTrend(): array
    {
        $trend = array_fill(0, 6, 0.0);
        $from = date('Y-m-d', strtotime('-41 days'));
        $rows = DB::table('goods_receipts')->where('damaged_qty', '>', 0)->where('received_date', '>=', $from)
            ->get(['received_date', 'damaged_qty']);
        foreach ($rows as $r) {
            $days = (int) floor((time() - strtotime((string) $r->received_date)) / 86400);
            $slot = 5 - min(5, max(0, intdiv($days, 7)));
            $trend[$slot] += (float) $r->damaged_qty;
        }

        return $trend;
    }

    /** Units ordered that have not arrived, outside the allowed tolerance, and how many are past their date. */
    private function notReceived(array $problems): array
    {
        $units = $lateUnits = 0.0;
        $lines = $late = $withCase = 0;
        $today = date('Y-m-d');
        foreach ($problems as $p) {
            if (! in_array('short', $p['exceptions'], true)) {
                continue;
            }
            $units += $p['quantity_outstanding'];
            $lines++;
            if (isset($p['open_cases']['short'])) {
                $withCase++;
            }
            if ($p['expected_delivery'] !== null && substr((string) $p['expected_delivery'], 0, 10) < $today) {
                $late++;
                $lateUnits += $p['quantity_outstanding'];
            }
        }

        return ['units' => $units, 'lines' => $lines, 'late' => $late, 'late_units' => $lateUnits, 'with_case' => $withCase];
    }
}