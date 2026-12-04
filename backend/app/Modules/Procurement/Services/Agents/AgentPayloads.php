<?php

namespace App\Modules\Procurement\Services\Agents;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Services\Scoring\SupplierFacts;

/**
 * Builds what the agents get to see (agents/procurement/schemas.py). Plain
 * facts only: no ids of people, no supplier contact details, no DB access.
 */
final class AgentPayloads
{
    private const MAX_CANDIDATES = 8;
    private const MAX_ROWS = 20;
    private const METRICS = [
        'orders', 'on_time_orders', 'on_time_pct', 'quality_issues', 'issue_pct', 'product_orders', 'product_on_time', 'product_issues',
        'receipts', 'receipt_issues', 'wrong_brand_count', 'avg_rating', 'avg_delay_days', 'lead_days', 'distance_km', 'trend_earlier_pct', 'trend_later_pct',
    ];

    /**
     * Request + scored candidates. Excluded, unscored and unrelated suppliers
     * are left out; the code's top 3 is always in.
     *
     * @param  array  $ranking  ScoringService::rank()
     * @return array{request: array, candidates: array, code_top3: int[]}
     */
    public static function ranking(ProcurementRequest $request, array $ranking): array
    {
        $top3 = array_column($ranking['suggested_top3'], 'supplier_id');
        $usable = array_filter($ranking['candidates'], fn ($c) => ! $c['excluded'] && $c['composite'] !== null && $c['relation'] !== 'none');
        $others = array_filter($usable, fn ($c) => ! in_array($c['supplier_id'], $top3, true));
        $room = array_column(array_slice($others, 0, self::MAX_CANDIDATES - count($top3)), 'supplier_id');
        $chosen = array_filter($usable, fn ($c) => in_array($c['supplier_id'], [...$top3, ...$room], true));

        return [
            'request' => [
                'request_number' => $request->request_number,
                'request_type' => $ranking['request_type'],
                'product_name' => $request->product?->product_name ?? $request->product_name ?? $request->title,
                'quantity' => (float) $request->quantity,
                'unit' => $request->product?->unit_of_measure ?? $request->unit_of_measure,
                'priority' => $request->priority,
                'required_date' => $request->required_date?->toDateString(),
            ],
            'candidates' => array_values(array_map(fn ($c) => self::candidate($c, $ranking['facts'][$c['supplier_id']], $request->product_id), $chosen)),
            'code_top3' => $top3,
        ];
    }

    private static function candidate(array $c, SupplierFacts $f, ?int $productId): array
    {
        $same = fn (array $row) => $productId !== null && $row['product_id'] === $productId;
        $latest = function (array $rows, string $dateKey) {
            usort($rows, fn ($a, $b) => strcmp((string) $a[$dateKey], (string) $b[$dateKey]));

            return array_slice($rows, -self::MAX_ROWS);
        };

        return [
            'supplier_id' => $c['supplier_id'],
            'name' => $c['name'],
            'city' => $c['city'],
            'code_rank' => $c['rank'],
            'composite' => $c['composite'],
            'confidence' => $c['confidence'],
            'relation' => $c['relation'],
            'quoted_price' => $c['quoted_price'],
            'sub_scores' => $c['evidence']['sub_scores'],
            'code_flags' => $c['flags'],
            'metrics' => array_intersect_key($c['evidence']['inputs'], array_flip(self::METRICS)),
            'history' => array_map(fn ($h) => [
                'order_date' => $h['order_date'],
                'promised_delivery_date' => $h['promised_delivery_date'],
                'actual_delivery_date' => $h['actual_delivery_date'],
                'delay_days' => $h['delay_days'],
                'on_time' => $h['on_time'],
                'quality_issue' => $h['quality_issue'],
                'same_product' => $same($h),
            ], $latest($f->history, 'order_date')),
            'receipts' => array_map(fn ($g) => [
                'received_date' => $g['received_date'],
                'condition' => $g['condition'],
                'quantity_received' => $g['quantity_received'],
                'damaged_qty' => $g['damaged_qty'],
                'wrong_brand' => $g['wrong_brand'],
                'rating' => $g['rating'],
                'review_comments' => $g['review_comments'] === null ? null : mb_substr($g['review_comments'], 0, 500),
                'same_product' => $same($g),
            ], $latest($f->receipts, 'received_date')),
        ];
    }

    public static function po(PurchaseOrder $po): array
    {
        $po->loadMissing(['lines.product', 'supplier', 'request']);

        return [
            'po_number' => $po->po_number,
            'supplier_name' => (string) $po->supplier?->name,
            'lines' => $po->lines->map(fn ($l) => [
                'description' => $l->item_description,
                'quantity' => (float) $l->quantity,
                'unit' => $l->product?->unit_of_measure ?? $po->request?->unit_of_measure,
                'unit_price' => (float) $l->unit_price,
                'line_total' => round((float) $l->quantity * (float) $l->unit_price, 2),
            ])->values()->all(),
            'total_amount' => (float) $po->total_amount,
            'expected_delivery' => $po->expected_delivery?->toDateString(),
        ];
    }

    /** Same facts, same hash: tells whether a saved AI answer still fits the data. */
    public static function hash(array $payload): string
    {
        return hash('sha256', json_encode($payload));
    }
}
