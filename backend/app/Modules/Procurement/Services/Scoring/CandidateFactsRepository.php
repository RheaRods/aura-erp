<?php

namespace App\Modules\Procurement\Services\Scoring;

use App\Modules\Procurement\Models\ProcurementRequest;
use Illuminate\Support\Facades\DB;

/**
 * Builds SupplierFacts for a request from the live tables. READ-ONLY:
 * suppliers, supplier_products, supplier_order_history (teammates'),
 * vendor_quotes, goods_receipts, purchase_orders, po_lines (procurement's).
 *
 *  - reorder:  every supplier is a candidate; price = this request's vendor
 *              quote, else the cheapest supplier_products quote for the product.
 *  - new_item: only suppliers whose catalogue (supplier_products) matches the
 *              item by name or category (CatalogueMatcher), or who sent a price
 *              for this request; none -> empty list
 *              ("needs discovery").
 */
class CandidateFactsRepository
{
    /** request_type may not exist yet (P2a not applied): treat as reorder. */
    public static function requestType(ProcurementRequest $request): string
    {
        return $request->getAttribute('request_type') === 'new_item' ? 'new_item' : 'reorder';
    }

    /** @return SupplierFacts[] */
    public function forRequest(ProcurementRequest $request, array $excludedSupplierIds): array
    {
        $type = self::requestType($request);
        $catalogue = $type === 'new_item' ? $this->catalogueMatches($request) : $this->catalogueForProduct($request->product_id);

        // A price given for THIS request beats the catalogue price.
        $requestQuotes = DB::table('vendor_quotes')->where('request_id', $request->id)->whereNotNull('supplier_id')
            ->pluck('quoted_price', 'supplier_id');

        $suppliers = DB::table('suppliers')
            ->select(['supplier_id', 'name', 'city', 'latitude', 'longitude', 'source', 'is_previous_supplier'])
            ->when($type === 'new_item', fn ($q) => $q->whereIn('supplier_id', [...array_keys($catalogue), ...$requestQuotes->keys()] ?: [0]))
            ->orderBy('name')
            ->get();
        if ($suppliers->isEmpty()) {
            return [];
        }
        $ids = $suppliers->pluck('supplier_id')->map(fn ($id) => (int) $id)->all();

        $history = DB::table('supplier_order_history')
            ->whereIn('supplier_id', $ids)
            ->get(['supplier_id', 'product_id', 'order_date', 'promised_delivery_date', 'actual_delivery_date', 'delay_days', 'on_time', 'quality_issue'])
            ->groupBy('supplier_id');

        $receipts = DB::table('goods_receipts as g')
            ->join('purchase_orders as po', 'po.id', '=', 'g.po_id')
            ->join('po_lines as l', 'l.id', '=', 'g.po_line_id')
            ->whereIn('po.supplier_id', $ids)
            ->get(['po.supplier_id', 'l.product_id', 'g.condition', 'g.damaged_qty', 'g.quantity_received', 'g.wrong_brand', 'g.rating', 'g.received_date', 'g.review_comments'])
            ->groupBy('supplier_id');

        $facts = [];
        foreach ($suppliers as $s) {
            $id = (int) $s->supplier_id;
            $cat = $catalogue[$id] ?? null;
            $price = isset($requestQuotes[$id]) ? (float) $requestQuotes[$id] : ($cat['price'] ?? null);

            $facts[] = new SupplierFacts(
                supplierId: $id,
                name: $s->name,
                city: $s->city,
                latitude: $s->latitude !== null ? (float) $s->latitude : null,
                longitude: $s->longitude !== null ? (float) $s->longitude : null,
                source: $s->source,
                isPreviousSupplier: (bool) $s->is_previous_supplier,
                quotedPrice: $price,
                priceSource: isset($requestQuotes[$id]) ? 'vendor_quote' : ($price !== null ? 'supplier_products' : null),
                productMatch: $cat['match'] ?? null,
                sellsProduct: $cat !== null,
                history: ($history[$id] ?? collect())->map(fn ($h) => [
                    'product_id' => $h->product_id !== null ? (int) $h->product_id : null,
                    'order_date' => (string) $h->order_date,
                    'promised_delivery_date' => $h->promised_delivery_date,
                    'actual_delivery_date' => $h->actual_delivery_date,
                    'delay_days' => $h->delay_days !== null ? (int) $h->delay_days : null,
                    'on_time' => $h->on_time === null ? null : (bool) $h->on_time,
                    'quality_issue' => (bool) $h->quality_issue,
                ])->values()->all(),
                receipts: ($receipts[$id] ?? collect())->map(fn ($g) => [
                    'product_id' => $g->product_id !== null ? (int) $g->product_id : null,
                    'condition' => $g->condition,
                    'damaged_qty' => (float) $g->damaged_qty,
                    'quantity_received' => (float) $g->quantity_received,
                    'wrong_brand' => (bool) $g->wrong_brand,
                    'rating' => $g->rating !== null ? (int) $g->rating : null,
                    'received_date' => $g->received_date,
                    'review_comments' => $g->review_comments,
                ])->values()->all(),
                excluded: in_array($id, $excludedSupplierIds, true),
                matchedOn: $cat['matched_on'] ?? null,
                matchedProduct: $cat['matched_product'] ?? null,
            );
        }

        return $facts;
    }

    /** supplier_id => [price, match] for an existing product. */
    private function catalogueForProduct(?int $productId): array
    {
        if (! $productId) {
            return [];
        }

        return $this->catalogueRows(DB::table('supplier_products')->where('product_id', $productId));
    }

    /** supplier_id => [price, match, matched_on, matched_product] for a new item. */
    private function catalogueMatches(ProcurementRequest $request): array
    {
        $name = (string) $request->product_name;
        $words = CatalogueMatcher::searchWords($name);
        $category = $request->getAttribute('category');
        if (! $words && ! $category) {
            return [];
        }

        // Wide net in SQL; CatalogueMatcher decides what really matches.
        $rows = DB::table('supplier_products as sp')
            ->leftJoin('item_master as im', 'im.product_id', '=', 'sp.product_id')
            ->where(function ($q) use ($words, $category) {
                foreach ($words as $w) {
                    $like = '%'.addcslashes($w, '%_\\').'%';
                    $q->orWhere('sp.product_name_raw', 'ilike', $like)->orWhere('im.product_name', 'ilike', $like);
                }
                if ($category) {
                    $q->orWhereRaw('lower(im.category) = ?', [mb_strtolower(trim($category))]);
                }
            })
            ->get(['sp.supplier_id', 'sp.product_name_raw', 'sp.quoted_price', 'sp.product_match_score', 'im.product_name', 'im.category']);

        return CatalogueMatcher::match($rows, $name, $category);
    }

    private function catalogueRows($query): array
    {
        $rank = fn ($score) => ['high' => 3, 'medium' => 2, 'low' => 1][$score ?? ''] ?? 0;
        $out = [];
        foreach ($query->get(['supplier_id', 'quoted_price', 'product_match_score']) as $r) {
            $id = (int) $r->supplier_id;
            $price = $r->quoted_price !== null ? (float) $r->quoted_price : null;
            $cur = $out[$id] ?? ['price' => null, 'match' => null];
            $out[$id] = [
                'price' => $price !== null && ($cur['price'] === null || $price < $cur['price']) ? $price : $cur['price'],
                'match' => $rank($r->product_match_score) > $rank($cur['match']) ? $r->product_match_score : $cur['match'],
            ];
        }

        return $out;
    }
}
