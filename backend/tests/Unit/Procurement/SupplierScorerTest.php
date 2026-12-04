<?php

namespace Tests\Unit\Procurement;

use App\Modules\Procurement\Services\Scoring\Confidence;
use App\Modules\Procurement\Services\Scoring\Geo;
use App\Modules\Procurement\Services\Scoring\SupplierFacts;
use App\Modules\Procurement\Services\Scoring\SupplierScorer;
use PHPUnit\Framework\TestCase;

/**
 * Pure unit tests for P3 scoring: no Laravel app, no DB. Fake data mirrors
 * docs/seed/supermarket_seed.sql (same coordinates, Maggi prices and the 33
 * delivery-history rows), so the five distributor profiles are:
 *   Salcete  reliable · Varca cheap but damaged · Colva often late
 *   Navelim  improving · Verna thin history
 */
class SupplierScorerTest extends TestCase
{
    // product ids for the 8 seed products
    private const COL = 1, ATTA = 2, BUT = 3, MAG = 4, SALT = 5, OIL = 6, SURF = 7, PARLE = 8;

    private function config(): array
    {
        return (require __DIR__.'/../../../app/Modules/Procurement/config.php')['scoring'];
    }

    private function scorer(): SupplierScorer
    {
        return new SupplierScorer($this->config());
    }

    /** [product, ordered, promised, actual, quality_issue] → history row (delay/on_time derived like the seed). */
    private static function h(int $product, string $ordered, string $promised, string $actual, bool $issue = false): array
    {
        $delay = (int) round((strtotime($actual) - strtotime($promised)) / 86400);

        return ['product_id' => $product, 'order_date' => $ordered, 'promised_delivery_date' => $promised,
            'actual_delivery_date' => $actual, 'delay_days' => $delay, 'on_time' => $delay <= 0, 'quality_issue' => $issue];
    }

    /** The five seed distributors, as facts for a Maggi (product 4) request. */
    private function seedSuppliers(?callable $tweak = null): array
    {
        $s = [
            'salcete' => new SupplierFacts(1, 'Salcete FMCG Distributors', 'Margao', 15.2832, 73.9862, 'existing', true, 146.00, 'supplier_products', 'high', true, [
                self::h(self::COL, '2026-08-04', '2026-08-06', '2026-08-06'), self::h(self::ATTA, '2026-08-18', '2026-08-20', '2026-08-20'),
                self::h(self::BUT, '2026-09-01', '2026-09-03', '2026-09-02'), self::h(self::MAG, '2026-09-15', '2026-09-17', '2026-09-17'),
                self::h(self::SALT, '2026-10-01', '2026-10-03', '2026-10-03'), self::h(self::OIL, '2026-10-14', '2026-10-16', '2026-10-16'),
                self::h(self::SURF, '2026-10-28', '2026-10-30', '2026-10-30'), self::h(self::PARLE, '2026-11-12', '2026-11-14', '2026-11-14'),
            ]),
            'varca' => new SupplierFacts(2, 'Varca Wholesale Traders', 'Varca', 15.2295, 73.9420, 'existing', true, 139.00, 'supplier_products', 'high', true, [
                self::h(self::COL, '2026-08-05', '2026-08-06', '2026-08-06'), self::h(self::ATTA, '2026-08-19', '2026-08-20', '2026-08-20', true),
                self::h(self::BUT, '2026-09-02', '2026-09-03', '2026-09-03', true), self::h(self::MAG, '2026-09-16', '2026-09-17', '2026-09-18'),
                self::h(self::SALT, '2026-10-02', '2026-10-03', '2026-10-03'), self::h(self::OIL, '2026-10-15', '2026-10-16', '2026-10-16', true),
                self::h(self::SURF, '2026-10-29', '2026-10-30', '2026-10-30'), self::h(self::PARLE, '2026-11-13', '2026-11-14', '2026-11-14', true),
            ]),
            'colva' => new SupplierFacts(3, 'Colva Agencies', 'Colva', 15.2799, 73.9227, 'existing', true, 143.00, 'supplier_products', 'high', true, [
                self::h(self::COL, '2026-08-06', '2026-08-08', '2026-08-11'), self::h(self::ATTA, '2026-08-20', '2026-08-22', '2026-08-26'),
                self::h(self::MAG, '2026-09-03', '2026-09-05', '2026-09-05'), self::h(self::SALT, '2026-09-17', '2026-09-19', '2026-09-21'),
                self::h(self::OIL, '2026-10-03', '2026-10-05', '2026-10-10'), self::h(self::PARLE, '2026-10-16', '2026-10-18', '2026-10-21'),
                self::h(self::COL, '2026-10-30', '2026-11-01', '2026-11-01'), self::h(self::MAG, '2026-11-14', '2026-11-16', '2026-11-20'),
            ]),
            'navelim' => new SupplierFacts(4, 'Navelim Supply Co.', 'Navelim', 15.2626, 73.9723, 'existing', true, 145.00, 'supplier_products', 'high', true, [
                self::h(self::COL, '2026-08-07', '2026-08-09', '2026-08-13', true), self::h(self::ATTA, '2026-08-21', '2026-08-23', '2026-08-26'),
                self::h(self::BUT, '2026-09-04', '2026-09-06', '2026-09-08', true), self::h(self::MAG, '2026-09-18', '2026-09-20', '2026-09-21'),
                self::h(self::SALT, '2026-10-04', '2026-10-06', '2026-10-06'), self::h(self::SURF, '2026-10-17', '2026-10-19', '2026-10-19'),
                self::h(self::PARLE, '2026-10-31', '2026-11-02', '2026-11-01'), self::h(self::COL, '2026-11-15', '2026-11-17', '2026-11-17'),
            ]),
            'verna' => new SupplierFacts(5, 'Verna Trade Links', 'Verna', 15.3637, 73.9436, 'discovered', false, 147.00, 'supplier_products', 'medium', true, [
                self::h(self::MAG, '2026-11-05', '2026-11-08', '2026-11-08'),
            ]),
        ];

        return $tweak ? $tweak($s) : $s;
    }

    private function byName(array $results): array
    {
        $out = [];
        foreach ($results as $r) {
            $out[strtolower(strtok($r['name'], ' '))] = $r;
        }

        return $out;
    }

    private static function codes(array $r, string $level): array
    {
        return array_values(array_map(fn ($f) => $f['code'], array_filter($r['flags'], fn ($f) => $f['level'] === $level)));
    }

    // ------------------------------------------------------------- reorder

    public function test_reorder_ranks_the_reliable_supplier_first_and_flags_every_profile(): void
    {
        $results = $this->scorer()->score(array_values($this->seedSuppliers()), 'reorder', self::MAG);
        $r = $this->byName($results);

        $this->assertSame('Salcete FMCG Distributors', $results[0]['name'], 'reliable supplier should rank first');
        $this->assertContains('reliable', self::codes($r['salcete'], 'green'));
        $this->assertSame([], self::codes($r['salcete'], 'red'));

        $this->assertContains('damaged_goods', self::codes($r['varca'], 'red'), 'cheap but damaged');
        $this->assertSame(1.0, $r['varca']['evidence']['sub_scores']['price'], 'Varca is the cheapest');
        $this->assertNotContains('improving', self::codes($r['varca'], 'green'), 'recent half is only 50% good: not "improving"');

        $this->assertContains('often_late', self::codes($r['colva'], 'red'));
        $this->assertSame(25, $r['colva']['evidence']['inputs']['on_time_pct']);

        $this->assertContains('improving', self::codes($r['navelim'], 'green'));
        $this->assertSame(0, $r['navelim']['evidence']['inputs']['trend_earlier_pct']);
        $this->assertSame(100, $r['navelim']['evidence']['inputs']['trend_later_pct']);

        $this->assertContains('thin_history', self::codes($r['verna'], 'amber'));
        $this->assertSame(1, $r['verna']['evidence']['inputs']['orders']);
    }

    public function test_reorder_scores_are_sorted_bounded_and_explained(): void
    {
        $results = $this->scorer()->score(array_values($this->seedSuppliers()), 'reorder', self::MAG);

        $composites = array_column($results, 'composite');
        $sorted = $composites;
        rsort($sorted);
        $this->assertSame($sorted, $composites, 'sorted by composite, highest first');
        $this->assertSame([1, 2, 3, 4, 5], array_column($results, 'rank'));

        foreach ($results as $r) {
            $this->assertGreaterThanOrEqual(0, $r['composite']);
            $this->assertLessThanOrEqual(100, $r['composite']);
            $this->assertGreaterThanOrEqual(0, $r['confidence']);
            $this->assertLessThanOrEqual(1, $r['confidence']);
            foreach (['request_type', 'history_scope', 'inputs', 'sub_scores', 'weights_used', 'coverage', 'confidence_parts'] as $k) {
                $this->assertArrayHasKey($k, $r['evidence']);
            }
            $this->assertSame('reorder', $r['evidence']['request_type']);
            $this->assertSame('overall', $r['evidence']['history_scope'], 'Maggi has < 3 orders per supplier, so overall history is used');
            $this->assertNull($r['evidence']['sub_scores']['match'], 'catalogue match only counts for new items');
        }
    }

    public function test_one_lucky_order_cannot_outrank_a_long_reliable_record(): void
    {
        $results = $this->scorer()->score(array_values($this->seedSuppliers()), 'reorder', self::MAG);
        $r = $this->byName($results);

        // Verna: 1 order, on time -> raw 100%, but smoothed toward the 70% prior.
        $this->assertSame(100, $r['verna']['evidence']['inputs']['on_time_pct']);
        $this->assertSame(0.775, $r['verna']['evidence']['sub_scores']['on_time'], '(1 + 0.7*3) / (1 + 3)');
        // Salcete: 8 of 8 on time -> barely pulled: (8 + 2.1) / 11
        $this->assertSame(0.918, $r['salcete']['evidence']['sub_scores']['on_time']);
        $this->assertSame('Salcete FMCG Distributors', $results[0]['name']);
        $this->assertGreaterThanOrEqual(5.0, $r['salcete']['composite'] - $r['verna']['composite'],
            'one good order stays clearly behind an 8-order reliable record (without smoothing the gap was < 3 points)');
        $this->assertLessThan(0.5, $r['verna']['confidence'], 'and the ranking says it is unsure about Verna');
    }

    public function test_confidence_is_lowest_for_thin_history(): void
    {
        $r = $this->byName($this->scorer()->score(array_values($this->seedSuppliers()), 'reorder', self::MAG));

        $this->assertLessThan($r['salcete']['confidence'], $r['verna']['confidence']);
        foreach (['salcete', 'varca', 'colva', 'navelim'] as $name) {
            $this->assertLessThan($r[$name]['confidence'], $r['verna']['confidence'], "Verna (1 order) should be less certain than $name (8 orders)");
        }
        $this->assertSame(0.1, $r['verna']['evidence']['confidence_parts']['depth']);
    }

    public function test_reorder_uses_this_products_history_when_it_has_enough_orders(): void
    {
        // Salcete is reliable overall, but late on all 3 of its Maggi orders.
        $suppliers = $this->seedSuppliers(function (array $s) {
            $old = $s['salcete'];
            $history = array_merge($old->history, [
                self::h(self::MAG, '2026-06-01', '2026-06-03', '2026-06-08'),
                self::h(self::MAG, '2026-07-01', '2026-07-03', '2026-07-09'),
            ]);
            // the existing Maggi row (on time) is replaced by a late one
            $history = array_map(fn ($h) => $h['product_id'] === self::MAG && $h['order_date'] === '2026-09-15'
                ? self::h(self::MAG, '2026-09-15', '2026-09-17', '2026-09-22') : $h, $history);
            $s['salcete'] = new SupplierFacts($old->supplierId, $old->name, $old->city, $old->latitude, $old->longitude, $old->source,
                $old->isPreviousSupplier, $old->quotedPrice, $old->priceSource, $old->productMatch, true, $history);

            return $s;
        });
        $r = $this->byName($this->scorer()->score(array_values($suppliers), 'reorder', self::MAG));

        $this->assertSame('product', $r['salcete']['evidence']['history_scope']);
        $this->assertSame(3, $r['salcete']['evidence']['inputs']['orders']);
        $this->assertSame(0, $r['salcete']['evidence']['inputs']['on_time_pct']);
        $this->assertContains('often_late', self::codes($r['salcete'], 'red'));
        $this->assertNotSame('Salcete FMCG Distributors', $this->scorer()->score(array_values($suppliers), 'reorder', self::MAG)[0]['name']);
    }

    public function test_receipts_feed_quality_rating_and_wrong_brand(): void
    {
        $suppliers = $this->seedSuppliers(function (array $s) {
            $o = $s['verna'];
            $s['verna'] = new SupplierFacts($o->supplierId, $o->name, $o->city, $o->latitude, $o->longitude, $o->source, false,
                $o->quotedPrice, $o->priceSource, $o->productMatch, true, $o->history, [
                    ['product_id' => self::MAG, 'condition' => 'good', 'damaged_qty' => 0, 'quantity_received' => 48, 'wrong_brand' => true, 'rating' => 2],
                    ['product_id' => self::MAG, 'condition' => 'damaged', 'damaged_qty' => 6, 'quantity_received' => 48, 'wrong_brand' => false, 'rating' => 1],
                ]);

            return $s;
        });
        $v = $this->byName($this->scorer()->score(array_values($suppliers), 'reorder', self::MAG))['verna'];

        $this->assertSame(2, $v['evidence']['inputs']['receipt_issues']);
        $this->assertSame(1.5, $v['evidence']['inputs']['avg_rating']);
        $this->assertSame(0.3, $v['evidence']['sub_scores']['rating']);
        $this->assertSame(1.0, $v['evidence']['inputs']['quality_rate'], 'both receipts had problems');
        $this->assertSame(0.51, $v['evidence']['sub_scores']['quality'], '(0 good + 0.85*3) / (2 + 3), smoothed, not a hard 0');
        $this->assertContains('wrong_brand', self::codes($v, 'red'));
        $this->assertContains('damaged_goods', self::codes($v, 'red'));
    }

    // ------------------------------------------------------ suggested top 3

    public function test_suggestions_skip_low_confidence_and_red_flags_then_fill_with_labelled_reasons(): void
    {
        $results = $this->scorer()->score(array_values($this->seedSuppliers()), 'reorder', self::MAG);
        $s = SupplierScorer::suggest($results, 0.5, 3);

        $this->assertCount(3, $s);
        // Only Salcete passes (confidence >= 50%, no red flag).
        $this->assertSame([1, false, []], [$s[0]['supplier_id'], $s[0]['filled_in'], $s[0]['skip_reasons']]);
        // The rest are the best skipped ones, in score order, with the reason.
        $this->assertSame([5, true, ['thin history']], [$s[1]['supplier_id'], $s[1]['filled_in'], $s[1]['skip_reasons']], 'Verna: 37% confidence');
        $this->assertSame([2, true, ['damaged goods']], [$s[2]['supplier_id'], $s[2]['filled_in'], $s[2]['skip_reasons']], 'Varca: red flag');
        $this->assertSame(146.0, $s[0]['unit_price']);
    }

    public function test_suggestions_need_no_fill_when_three_suppliers_qualify(): void
    {
        // Three clean, well-known suppliers (copies of Salcete's record at different prices).
        $o = $this->seedSuppliers()['salcete'];
        $clean = [];
        foreach ([[11, 'Alpha', 146.0], [12, 'Beta', 150.0], [13, 'Gamma', 155.0], [14, 'Delta', 160.0]] as [$id, $name, $price]) {
            $clean[] = new SupplierFacts($id, $name, 'Margao', $o->latitude, $o->longitude, 'existing', true, $price, 'supplier_products', 'high', true, $o->history);
        }
        $s = SupplierScorer::suggest($this->scorer()->score($clean, 'reorder', self::MAG), 0.5, 3);

        $this->assertSame([11, 12, 13], array_column($s, 'supplier_id'), 'best three by score, cheapest first here');
        $this->assertSame([false, false, false], array_column($s, 'filled_in'));
    }

    public function test_suggestions_never_include_excluded_or_unscored_suppliers(): void
    {
        $suppliers = $this->seedSuppliers(function (array $s) {
            $o = $s['salcete'];
            $s['salcete'] = new SupplierFacts($o->supplierId, $o->name, $o->city, $o->latitude, $o->longitude, $o->source,
                true, $o->quotedPrice, $o->priceSource, $o->productMatch, true, $o->history, [], excluded: true);

            return $s;
        });
        $s = SupplierScorer::suggest($this->scorer()->score(array_values($suppliers), 'reorder', self::MAG), 0.5, 3);

        $this->assertNotContains(1, array_column($s, 'supplier_id'), 'excluded Salcete is never suggested');
        $this->assertCount(3, $s);
        $this->assertSame([true, true, true], array_column($s, 'filled_in'), 'no clean supplier left: all three are labelled fills');
        $this->assertSame([], SupplierScorer::suggest([], 0.5, 3));
    }

    // ------------------------------------------------------------ new_item

    public function test_new_item_uses_overall_history_match_and_is_always_low_confidence(): void
    {
        $results = $this->scorer()->score(array_values($this->seedSuppliers()), 'new_item', null);
        $r = $this->byName($results);

        $this->assertSame('Salcete FMCG Distributors', $results[0]['name']);
        foreach ($results as $c) {
            $this->assertSame('new_item', $c['evidence']['request_type']);
            $this->assertSame('overall', $c['evidence']['history_scope']);
            $this->assertNotNull($c['evidence']['sub_scores']['match']);
            $this->assertArrayHasKey('match', $c['evidence']['weights_used']);
            $this->assertLessThanOrEqual(0.6, $c['confidence'], 'new items are capped at 0.6');
            $this->assertContains('new_item_review', self::codes($c, 'amber'));
        }
        $this->assertSame(1.0, $r['salcete']['evidence']['sub_scores']['match']);
        $this->assertSame(0.6, $r['verna']['evidence']['sub_scores']['match'], 'medium match');
        $this->assertContains('damaged_goods', self::codes($r['varca'], 'red'));
        $this->assertContains('often_late', self::codes($r['colva'], 'red'));
        $this->assertContains('improving', self::codes($r['navelim'], 'green'));
        $this->assertContains('thin_history', self::codes($r['verna'], 'amber'));
    }

    public function test_new_item_with_no_matching_suppliers_returns_nothing(): void
    {
        $this->assertSame([], $this->scorer()->score([], 'new_item', null), 'empty → UI shows "No suppliers found – needs discovery"');
    }

    // --------------------------------------------------------------- edges

    public function test_missing_request_type_is_treated_as_reorder(): void
    {
        $a = $this->scorer()->score(array_values($this->seedSuppliers()), '', self::MAG);
        $b = $this->scorer()->score(array_values($this->seedSuppliers()), 'reorder', self::MAG);
        $this->assertSame('reorder', $a[0]['evidence']['request_type']);
        $this->assertSame(array_column($b, 'composite'), array_column($a, 'composite'));
    }

    public function test_excluded_supplier_goes_last_with_a_red_flag(): void
    {
        $suppliers = $this->seedSuppliers(function (array $s) {
            $o = $s['salcete'];
            $s['salcete'] = new SupplierFacts($o->supplierId, $o->name, $o->city, $o->latitude, $o->longitude, $o->source,
                true, $o->quotedPrice, $o->priceSource, $o->productMatch, true, $o->history, [], excluded: true);

            return $s;
        });
        $results = $this->scorer()->score(array_values($suppliers), 'reorder', self::MAG);

        $last = end($results);
        $this->assertSame('Salcete FMCG Distributors', $last['name']);
        $this->assertContains('excluded', self::codes($last, 'red'));
    }

    public function test_no_history_falls_back_to_distance_for_lead_time_and_scores_without_fake_zeros(): void
    {
        $new = new SupplierFacts(9, 'Brand New Traders', 'Margao', 15.2832, 73.9862, 'discovered', false, null, null, null, false, []);
        [$r] = $this->scorer()->score([$new], 'reorder', self::MAG);

        $this->assertSame('distance_estimate', $r['evidence']['inputs']['lead_time_source']);
        $this->assertNull($r['evidence']['sub_scores']['on_time']);
        $this->assertNull($r['evidence']['sub_scores']['price']);
        $this->assertNotNull($r['composite'], 'scored on what exists (lead time + distance), not dragged to 0');
        $this->assertContains('thin_history', self::codes($r, 'amber'));
        $this->assertContains('no_price', self::codes($r, 'amber'));
        $this->assertLessThan(0.5, $r['confidence']);
    }

    public function test_haversine_and_stdev(): void
    {
        $km = Geo::haversineKm(15.2320, 73.9437, 15.2832, 73.9862); // Varca → Margao
        $this->assertEqualsWithDelta(7.3, $km, 0.5);
        $this->assertNull(Geo::haversineKm(15.2, 73.9, null, 73.9));
        $this->assertEqualsWithDelta(1.0, Confidence::stdev([1, 2, 3]), 0.0001);
    }
}
