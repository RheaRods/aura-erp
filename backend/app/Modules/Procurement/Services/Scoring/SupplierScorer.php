<?php

namespace App\Modules\Procurement\Services\Scoring;

/**
 * Scores candidate suppliers for one request. PURE: no DB, no clock, no AI.
 * Input: SupplierFacts[]; output: candidates sorted by composite score, each
 * with an "evidence" object (inputs + sub-scores + weights + flags +
 * confidence parts) so the ranking is explainable and P4 agents can reason
 * over it.
 *
 * All sub-scores are 0..1 (null = no data, never a fake 0). The composite is
 * a 0..100 weighted average over the sub-scores that have data.
 */
final class SupplierScorer
{
    private FlagRules $flags;
    private Confidence $confidence;

    public function __construct(private readonly array $cfg)
    {
        $this->flags = new FlagRules($cfg['flags'] + ['max_km' => $cfg['distance']['max_km']]);
        $this->confidence = new Confidence($cfg['confidence']);
    }

    public static function fromConfig(): self
    {
        return new self(config('procurement.scoring'));
    }

    /**
     * @param  SupplierFacts[]  $candidates
     * @param  string  $requestType  'reorder' | 'new_item' (anything else is treated as reorder)
     */
    public function score(array $candidates, string $requestType, ?int $productId): array
    {
        $requestType = $requestType === 'new_item' ? 'new_item' : 'reorder';
        $weights = $this->cfg['weights'][$requestType];

        $prices = array_filter(array_map(fn (SupplierFacts $f) => $f->excluded ? null : $f->quotedPrice, $candidates), fn ($p) => $p !== null && $p > 0);
        $cheapest = $prices ? min($prices) : null;

        $rows = [];
        foreach ($candidates as $f) {
            $m = $this->metrics($f, $requestType, $productId);
            $m['cheapest_price'] = $cheapest;

            $sub = [
                'price' => ($f->quotedPrice !== null && $f->quotedPrice > 0 && $cheapest !== null) ? $cheapest / $f->quotedPrice : null,
                'lead_time' => $m['lead_days'] !== null ? $this->scale($m['lead_days'], $this->cfg['lead_time']['worst_days'], $this->cfg['lead_time']['best_days']) : null,
                'on_time' => $m['on_time_smoothed'],
                'quality' => $m['quality_smoothed'],
                'rating' => $m['avg_rating'] !== null ? $m['avg_rating'] / 5 : null,
                'distance' => $m['distance_km'] !== null ? $this->scale($m['distance_km'], $this->cfg['distance']['max_km'], 0) : null,
                'match' => $requestType === 'new_item' && $f->productMatch !== null ? ($this->cfg['match_scores'][$f->productMatch] ?? null) : null,
            ];

            $wSum = 0.0;
            $acc = 0.0;
            $used = [];
            foreach ($weights as $key => $w) {
                if ($sub[$key] !== null && $w > 0) {
                    $acc += $w * $sub[$key];
                    $wSum += $w;
                    $used[$key] = $w;
                }
            }
            $composite = $wSum > 0 ? round($acc / $wSum * 100, 1) : null;
            $coverage = $wSum / array_sum($weights);

            $rows[] = [
                'facts' => $f,
                'metrics' => $m,
                'sub_scores' => array_map(fn ($v) => $v === null ? null : round($v, 3), $sub),
                'weights_used' => $used,
                'composite' => $composite,
                'coverage' => $coverage,
                'flags' => $flags = $this->flags->evaluate($m, $requestType),
                'tier' => self::tier($m['relation'], $flags),
            ];
        }

        // Excluded suppliers last; then by tier (see tier()); then composite (no score last); then name.
        usort($rows, fn ($a, $b) => [$a['facts']->excluded, $a['tier'], $a['composite'] === null, -($a['composite'] ?? 0), $a['facts']->name]
            <=> [$b['facts']->excluded, $b['tier'], $b['composite'] === null, -($b['composite'] ?? 0), $b['facts']->name]);

        $out = [];
        foreach ($rows as $i => $r) {
            $next = $rows[$i + 1]['composite'] ?? null;
            $gap = ($r['composite'] !== null && $next !== null && ! $rows[$i + 1]['facts']->excluded) ? $r['composite'] - $next : null;
            $conf = $this->confidence->compute($r['metrics']['orders'], $r['metrics']['delay_days'], $r['coverage'], $gap, $requestType);
            $f = $r['facts'];

            $out[] = [
                'rank' => $i + 1,
                'supplier_id' => $f->supplierId,
                'name' => $f->name,
                'city' => $f->city,
                'source' => $f->source,
                'is_previous_supplier' => $f->isPreviousSupplier,
                'sells_product' => $f->sellsProduct,
                'relation' => $r['metrics']['relation'],
                'quoted_price' => $f->quotedPrice,
                'excluded' => $f->excluded,
                'composite' => $r['composite'],
                'confidence' => $conf['value'],
                'flags' => $r['flags'],
                'evidence' => [
                    'request_type' => $requestType,
                    'history_scope' => $r['metrics']['scope'],
                    'inputs' => array_diff_key($r['metrics'], array_flip(['delay_days', 'scope', 'excluded'])),
                    'sub_scores' => $r['sub_scores'],
                    'weights_used' => $r['weights_used'],
                    'coverage' => round($r['coverage'], 3),
                    'gap_to_next' => $gap,
                    'confidence_parts' => $conf['parts'],
                ],
            ];
        }

        return $out;
    }

    /**
     * Reorder order: suppliers who already delivered THIS product without red
     * flags stay on top; then everyone else who can supply it (earlier
     * suppliers with red flags + alternatives that list it), by score; then
     * suppliers with no link to the product. New items have no such history.
     */
    private static function tier(string $relation, array $flags): int
    {
        $red = array_filter($flags, fn ($f) => $f['level'] === 'red') !== [];

        return match (true) {
            $relation === 'supplied_before' && ! $red => 0,
            $relation === 'none' => 2,
            default => 1,
        };
    }

    /**
     * The suggested top N from scored candidates (already sorted):
     *  1. best candidates with confidence >= min and NO red flag;
     *  2. if fewer than N, fill with the best skipped ones, each with the
     *     reason it was skipped ("thin history", "damaged goods"), so the
     *     manager decides. Excluded / unscored candidates are never suggested.
     * Suppliers with no link to the product are not suggested either.
     * Skipped candidates stay in the full list; this only picks suggestions.
     *
     * @return array<int, array{supplier_id:int, rank:int, composite:float, confidence:float, unit_price:?float, filled_in:bool, skip_reasons:string[]}>
     */
    public static function suggest(array $candidates, float $minConfidence, int $size = 3): array
    {
        $pool = array_values(array_filter($candidates, fn ($c) => ! $c['excluded'] && $c['composite'] !== null && $c['relation'] !== 'none'));

        $reasons = function (array $c) use ($minConfidence): array {
            $r = array_values(array_map(fn ($f) => strtolower($f['label']), array_filter($c['flags'], fn ($f) => $f['level'] === 'red')));
            if ($c['confidence'] < $minConfidence) {
                $thin = array_filter($c['flags'], fn ($f) => $f['code'] === 'thin_history');
                $r[] = $thin ? 'thin history' : 'low confidence ('.round($c['confidence'] * 100).'%)';
            }

            return $r;
        };
        $pick = fn (array $c, bool $filled) => [
            'supplier_id' => $c['supplier_id'],
            'rank' => $c['rank'],
            'composite' => $c['composite'],
            'confidence' => $c['confidence'],
            'unit_price' => $c['quoted_price'],
            'filled_in' => $filled,
            'skip_reasons' => $filled ? $reasons($c) : [],
        ];

        $eligible = array_filter($pool, fn ($c) => $reasons($c) === []);
        $out = array_map(fn ($c) => $pick($c, false), array_slice(array_values($eligible), 0, $size));

        if (count($out) < $size) {
            $skipped = array_filter($pool, fn ($c) => $reasons($c) !== []); // already in list order
            foreach (array_slice(array_values($skipped), 0, $size - count($out)) as $c) {
                $out[] = $pick($c, true);
            }
        }

        return $out;
    }

    /** Facts → plain metrics for one supplier (history scope, rates, lead time, distance, trend). */
    private function metrics(SupplierFacts $f, string $requestType, ?int $productId): array
    {
        $all = $f->history;
        $productRows = $productId !== null ? array_values(array_filter($all, fn ($h) => ($h['product_id'] ?? null) === $productId)) : [];

        if ($requestType === 'reorder' && count($productRows) >= $this->cfg['min_product_orders']) {
            $rows = $productRows;
            $scope = 'product';
            $receipts = array_values(array_filter($f->receipts, fn ($g) => ($g['product_id'] ?? null) === $productId));
        } else {
            $rows = $all;
            $scope = $all ? 'overall' : 'none';
            $receipts = $f->receipts;
        }
        usort($rows, fn ($a, $b) => strcmp($a['order_date'], $b['order_date']));

        $relation = match (true) {
            $requestType === 'new_item' && ($f->sellsProduct || $f->quotedPrice === null) => 'catalogue_match',
            $productRows !== [] => 'supplied_before',
            $f->sellsProduct || $f->quotedPrice !== null => 'lists_product',
            default => 'none',
        };

        $orders = count($rows);
        $onTime = count(array_filter($rows, fn ($h) => ($h['on_time'] ?? false) === true));
        $issues = count(array_filter($rows, fn ($h) => ($h['quality_issue'] ?? false) === true));
        $leads = [];
        $delays = [];
        foreach ($rows as $h) {
            if (! empty($h['actual_delivery_date'])) {
                $leads[] = (strtotime($h['actual_delivery_date']) - strtotime($h['order_date'])) / 86400;
            }
            if (isset($h['delay_days'])) {
                $delays[] = (float) $h['delay_days'];
            }
        }

        $rIssue = fn ($g) => ($g['condition'] ?? 'good') !== 'good' || (float) ($g['damaged_qty'] ?? 0) > 0 || ! empty($g['wrong_brand']);
        $receiptIssues = count(array_filter($receipts, $rIssue));
        $ratings = array_values(array_filter(array_map(fn ($g) => $g['rating'] ?? null, $receipts), fn ($r) => $r !== null));
        $wrongBrand = count(array_filter($receipts, fn ($g) => ! empty($g['wrong_brand'])));

        $historyIssueRate = $orders ? $issues / $orders : null;
        $receiptIssueRate = $receipts ? $receiptIssues / count($receipts) : null;
        // max(), not sum: P2 writes one history row per receipt, so adding both would double count.
        $qualityRate = ($historyIssueRate === null && $receiptIssueRate === null) ? null : max($historyIssueRate ?? 0, $receiptIssueRate ?? 0);

        // Smoothed rates (see config scoring.smoothing): evidence keeps the raw values too.
        $sm = $this->cfg['smoothing'];
        $smooth = fn (float $good, int $n, array $p) => ($good + $p['prior'] * $p['weight']) / ($n + $p['weight']);
        $onTimeSmoothed = $orders ? $smooth($onTime, $orders, $sm['on_time']) : null;
        $qualityN = max($orders, count($receipts)); // same "max, not sum" rule as the rate
        $qualitySmoothed = $qualityRate === null ? null : $smooth((1 - $qualityRate) * $qualityN, $qualityN, $sm['quality']);

        $store = $this->cfg['store'];
        $distance = Geo::haversineKm($store['lat'], $store['lng'], $f->latitude, $f->longitude);

        if ($leads) {
            $leadDays = array_sum($leads) / count($leads);
            $leadSource = 'history';
        } elseif ($distance !== null) {
            $lt = $this->cfg['lead_time'];
            $leadDays = $lt['fallback_base_days'] + $distance / $lt['fallback_km_per_day'];
            $leadSource = 'distance_estimate';
        } else {
            $leadDays = null;
            $leadSource = null;
        }

        // Trend: share of "good" deliveries (on time, no issue) in the earlier vs later half.
        $trendEarlier = $trendLater = $trendGain = null;
        if ($orders >= $this->cfg['flags']['improving_min_orders']) {
            $half = intdiv($orders, 2);
            $good = fn ($h) => ($h['on_time'] ?? false) === true && ($h['quality_issue'] ?? false) !== true;
            $earlier = array_slice($rows, 0, $half);
            $later = array_slice($rows, $orders - $half);
            $trendEarlier = (int) round(count(array_filter($earlier, $good)) / max(1, count($earlier)) * 100);
            $trendLater = (int) round(count(array_filter($later, $good)) / max(1, count($later)) * 100);
            $trendGain = $trendLater - $trendEarlier;
        }

        return [
            'scope' => $scope,
            'relation' => $relation,
            'excluded' => $f->excluded,
            'quoted_price' => $f->quotedPrice,
            'price_source' => $f->priceSource,
            'product_match' => $f->productMatch,
            'matched_on' => $f->matchedOn,
            'matched_product' => $f->matchedProduct,
            'orders' => $orders,
            'product_orders' => count($productRows),
            'product_on_time' => count(array_filter($productRows, fn ($h) => ($h['on_time'] ?? false) === true)),
            'product_issues' => count(array_filter($productRows, fn ($h) => ($h['quality_issue'] ?? false) === true)),
            'product_last_order' => $productRows ? max(array_column($productRows, 'order_date')) : null,
            'on_time_orders' => $onTime,
            'on_time_pct' => $orders ? (int) round($onTime / $orders * 100) : null,
            'on_time_smoothed' => $onTimeSmoothed === null ? null : round($onTimeSmoothed, 3),
            'quality_smoothed' => $qualitySmoothed === null ? null : round($qualitySmoothed, 3),
            'quality_issues' => $issues,
            'issue_pct' => $orders ? (int) round($issues / $orders * 100) : 0,
            'receipts' => count($receipts),
            'receipt_issues' => $receiptIssues,
            'wrong_brand_count' => $wrongBrand,
            'quality_rate' => $qualityRate === null ? null : round($qualityRate, 3),
            'avg_rating' => $ratings ? round(array_sum($ratings) / count($ratings), 2) : null,
            'lead_days' => $leadDays === null ? null : round($leadDays, 2),
            'lead_time_source' => $leadSource,
            'avg_delay_days' => $delays ? round(array_sum($delays) / count($delays), 2) : null,
            'delay_days' => $delays,
            'distance_km' => $distance === null ? null : round($distance, 2),
            'trend_earlier_pct' => $trendEarlier,
            'trend_later_pct' => $trendLater,
            'trend_gain_pct' => $trendGain,
        ];
    }

    /** Linear 0..1: $worst → 0, $best → 1, clamped. */
    private function scale(float $value, float $worst, float $best): float
    {
        if ($worst == $best) {
            return 1.0;
        }

        return max(0.0, min(1.0, ($worst - $value) / ($worst - $best)));
    }
}
