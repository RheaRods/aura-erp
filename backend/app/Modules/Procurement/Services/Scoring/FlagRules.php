<?php

namespace App\Modules\Procurement\Services\Scoring;

/**
 * Red / amber / green flags from simple, explainable rules. P4 agents may
 * refine the wording and add judgment, but never replace these facts.
 */
final class FlagRules
{
    public function __construct(private readonly array $cfg) {}

    /**
     * @param  array  $m  metrics computed by SupplierScorer (see its "inputs" evidence)
     * @return array<int, array{level:string, code:string, label:string, reason:string}>
     */
    public function evaluate(array $m, string $requestType): array
    {
        $c = $this->cfg;
        $flags = [];
        $add = function (string $level, string $code, string $label, string $reason) use (&$flags) {
            $flags[] = compact('level', 'code', 'label', 'reason');
        };

        if ($m['excluded']) {
            $add('red', 'excluded', 'Declined / timed out', 'Already declined or missed the reply deadline on this request.');
        }

        $issues = max($m['quality_issues'], $m['receipt_issues']);
        if ($issues >= $c['damaged_goods_min_issues']) {
            $add('red', 'damaged_goods', 'Damaged goods', "{$issues} deliveries with quality problems (damaged, wrong brand or bad condition).");
        }
        if ($m['wrong_brand_count'] > 0) {
            $add('red', 'wrong_brand', 'Wrong brand delivered', "Delivered the wrong brand {$m['wrong_brand_count']} time(s).");
        }
        if ($m['orders'] >= $c['often_late_min_orders'] && $m['on_time_pct'] !== null && $m['on_time_pct'] < $c['often_late_below_pct']) {
            $add('red', 'often_late', 'Often late', "Only {$m['on_time_pct']}% of {$m['orders']} orders arrived on time.");
        }
        if ($m['orders'] < $c['thin_history_below_orders']) {
            $add('amber', 'thin_history', 'Thin history', $m['orders'] === 0 ? 'No past orders on record.' : "Only {$m['orders']} past order(s) on record.");
        }
        if ($m['quoted_price'] === null) {
            $add('amber', 'no_price', 'No price quoted', 'No quote for this product; price not scored.');
        }
        if ($m['distance_km'] !== null && $m['distance_km'] > $this->cfg['max_km']) {
            $add('amber', 'far_away', 'Far from the store', round($m['distance_km'], 1).' km from the store.');
        }
        if ($m['matched_on'] === 'category') {
            $add('amber', 'category_match', 'Category match only', 'Sells this category, but no listing matches the item itself. Ask whether they carry it.');
        }
        if ($requestType === 'new_item') {
            $add('amber', 'new_item_review', 'Low confidence: manager review', 'New item: no sales or delivery history for this exact product yet.');
        }
        if ($m['orders'] >= $c['reliable_min_orders'] && $m['on_time_pct'] >= $c['reliable_on_time_pct'] && $m['issue_pct'] <= $c['reliable_max_issue_pct']) {
            $add('green', 'reliable', 'Reliable', "{$m['on_time_pct']}% on time over {$m['orders']} orders, {$m['issue_pct']}% quality issues.");
        }
        if ($m['trend_gain_pct'] !== null && $m['trend_gain_pct'] >= $c['improving_min_gain_pct'] && $m['trend_later_pct'] >= $c['improving_min_later_pct']) {
            $add('green', 'improving', 'Improving', "Good deliveries rose from {$m['trend_earlier_pct']}% to {$m['trend_later_pct']}% (earlier vs recent orders).");
        }

        return $flags;
    }
}
