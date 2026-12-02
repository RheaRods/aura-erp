<?php

namespace Tests\Unit\Procurement;

use App\Modules\Procurement\Services\Scoring\CatalogueMatcher;
use App\Modules\Procurement\Services\Scoring\SupplierFacts;
use App\Modules\Procurement\Services\Scoring\SupplierScorer;
use PHPUnit\Framework\TestCase;

/** Who is a candidate and in what order (pure: no app, no DB). */
class CandidateOrderTest extends TestCase
{
    private const PRODUCT = 4, OTHER = 9;

    private function score(array $facts, string $type = 'reorder'): array
    {
        $cfg = (require __DIR__.'/../../../app/Modules/Procurement/config.php')['scoring'];

        return (new SupplierScorer($cfg))->score($facts, $type, $type === 'new_item' ? null : self::PRODUCT);
    }

    /** $n deliveries of $product, each $late days late. */
    private static function orders(int $product, int $n, int $late = 0, bool $issue = false): array
    {
        return array_map(fn ($i) => [
            'product_id' => $product, 'order_date' => sprintf('2026-%02d-01', $i + 1), 'promised_delivery_date' => sprintf('2026-%02d-03', $i + 1),
            'actual_delivery_date' => sprintf('2026-%02d-%02d', $i + 1, 3 + $late), 'delay_days' => $late, 'on_time' => $late <= 0, 'quality_issue' => $issue,
        ], range(0, $n - 1));
    }

    private static function supplier(int $id, string $name, ?float $price, array $history, bool $sells = true): SupplierFacts
    {
        return new SupplierFacts($id, $name, 'Margao', 15.2832, 73.9862, 'existing', true, $price, null, null, $sells, $history);
    }

    public function test_good_previous_suppliers_stay_above_a_higher_scoring_alternative(): void
    {
        $r = $this->score([
            self::supplier(1, 'Cheap alternative', 100, self::orders(self::OTHER, 8)),   // never supplied this product
            self::supplier(2, 'Good previous', 150, self::orders(self::PRODUCT, 4)),
            self::supplier(3, 'Late previous', 100, self::orders(self::PRODUCT, 4, late: 5)),
            self::supplier(4, 'Unrelated', null, self::orders(self::OTHER, 8), sells: false),
        ]);

        $this->assertSame(['Good previous', 'Cheap alternative', 'Late previous', 'Unrelated'], array_column($r, 'name'));
        $this->assertSame(['supplied_before', 'lists_product', 'supplied_before', 'none'], array_column($r, 'relation'));
        $this->assertGreaterThan($r[0]['composite'], $r[1]['composite'], 'the alternative scores higher but history of this product wins');
        $this->assertContains('often_late', array_column($r[2]['flags'], 'code'), 'bad history is flagged, not hidden');
        $this->assertSame(4, $r[2]['evidence']['inputs']['product_orders']);
        $this->assertSame(0, $r[2]['evidence']['inputs']['product_on_time']);
        $this->assertSame('2026-04-01', $r[0]['evidence']['inputs']['product_last_order']);

        $this->assertNotContains(4, array_column(SupplierScorer::suggest($r, 0.5), 'supplier_id'), 'never suggest a supplier with no link to the product');
    }

    private static function listing(int $supplier, ?string $raw, ?float $price, ?string $category = null, ?string $product = null, ?string $score = null): object
    {
        return (object) ['supplier_id' => $supplier, 'product_name_raw' => $raw, 'product_name' => $product, 'category' => $category, 'quoted_price' => $price, 'product_match_score' => $score];
    }

    public function test_new_item_price_only_comes_from_the_same_item_and_size(): void
    {
        $m = CatalogueMatcher::match([
            self::listing(1, 'NESCAFE Classic Coffee 100g (case of 24)', 310.0),
            self::listing(2, 'Nescafe Classic 50g', 160.0),
            self::listing(3, 'Bru Gold 100g', 290.0, 'Beverages'),
            self::listing(4, 'Classic Salted Chips 100g', 20.0, 'Snacks'),
        ], 'Nescafe Classic 100g', 'beverages ');

        $this->assertSame([310.0, 'high', 'name'], [$m[1]['price'], $m[1]['match'], $m[1]['matched_on']]);
        $this->assertSame([null, 'medium', 'size'], [$m[2]['price'], $m[2]['match'], $m[2]['matched_on']], 'another size is not a quote');
        $this->assertSame([null, 'low', 'category'], [$m[3]['price'], $m[3]['match'], $m[3]['matched_on']], 'another product is not a quote');
        $this->assertArrayNotHasKey(4, $m, 'sharing one word is not a match');
    }

    public function test_sharing_a_brand_is_not_a_match(): void
    {
        $this->assertSame([], CatalogueMatcher::match([self::listing(1, 'Tata Salt 1kg', 22.0, 'Staples')], 'Tata Coffee Grand 100g', 'Beverages'));
    }

    public function test_best_listing_per_supplier_wins_then_the_cheapest(): void
    {
        $m = CatalogueMatcher::match([
            self::listing(1, 'Bru Gold 100g', 290.0, 'Beverages'),
            self::listing(1, 'Nescafe Classic 100g', 320.0, 'Beverages'),
            self::listing(1, 'Nescafe Classic 100g jar', 305.0, 'Beverages'),
            self::listing(1, 'Nescafe Classic 100g old', 100.0, 'Beverages', score: 'low'),
        ], 'Nescafe Classic 100g', 'Beverages');

        $this->assertSame([305.0, 'high'], [$m[1]['price'], $m[1]['match']]);
    }
}
