<?php

namespace App\Modules\Procurement\Services\Scoring;

/**
 * Raw, already-fetched facts about one candidate supplier for one request.
 * Built by CandidateFactsRepository (read-only DB) or by hand in tests.
 * The scorer only ever sees this: no DB access inside scoring.
 */
final class SupplierFacts
{
    /**
     * @param  array<int, array{order_date:string, promised_delivery_date:?string, actual_delivery_date:?string, delay_days:?int, on_time:?bool, quality_issue:?bool, product_id:?int}>  $history
     *         supplier_order_history rows for this supplier (all products), any order
     * @param  array<int, array{product_id:?int, condition:?string, damaged_qty:float, quantity_received:float, wrong_brand:bool, rating:?int, received_date?:?string, review_comments?:?string}>  $receipts
     *         goods_receipts on this supplier's POs
     */
    public function __construct(
        public readonly int $supplierId,
        public readonly string $name,
        public readonly ?string $city = null,
        public readonly ?float $latitude = null,
        public readonly ?float $longitude = null,
        public readonly ?string $source = null,
        public readonly bool $isPreviousSupplier = false,
        public readonly ?float $quotedPrice = null,   // this request's vendor_quote, else supplier_products price
        public readonly ?string $priceSource = null,  // 'vendor_quote' | 'supplier_products' | null
        public readonly ?string $productMatch = null, // supplier_products.product_match_score (high|medium|low)
        public readonly bool $sellsProduct = false,
        public readonly array $history = [],
        public readonly array $receipts = [],
        public readonly bool $excluded = false,       // declined / timed out on this request
        public readonly ?string $matchedOn = null,      // new_item: 'name' | 'size' | 'category' (CatalogueMatcher)
        public readonly ?string $matchedProduct = null, // new_item: the listing that matched
    ) {}
}
