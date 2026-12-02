<?php

namespace App\Modules\Procurement\Services\Scoring;

/**
 * Which suppliers might sell a NEW item (no item_master row), judged from
 * their supplier_products rows. PURE: no DB.
 *
 *  - name:     every word AND size of the request is in the listing
 *              ("Nescafe Classic 100g") -> high, and its price is a real quote
 *  - size:     every word but not the same size -> medium, NO price
 *  - category: only the category is the same -> low, NO price
 *
 * Price is only taken from a full name match: the price of some other product
 * must never end up as the quote for this one.
 */
final class CatalogueMatcher
{
    private const LEVELS = ['high' => 3, 'medium' => 2, 'low' => 1];

    /**
     * @param  iterable<object>  $rows  supplier_id, product_name_raw, product_name, category, quoted_price, product_match_score
     * @return array<int, array{price: ?float, match: string, matched_on: string, matched_product: ?string}> by supplier_id
     */
    public static function match(iterable $rows, string $itemName, ?string $category): array
    {
        [$words, $sizes] = self::tokens($itemName);
        $category = mb_strtolower(trim((string) $category));

        $best = [];
        foreach ($rows as $r) {
            $found = self::classify($r, $words, $sizes, $category);
            if ($found === null) {
                continue;
            }
            $id = (int) $r->supplier_id;
            $cur = $best[$id] ?? null;
            $better = $cur === null
                || self::LEVELS[$found['match']] > self::LEVELS[$cur['match']]
                || ($found['match'] === $cur['match'] && $found['price'] !== null && ($cur['price'] === null || $found['price'] < $cur['price']));
            if ($better) {
                $best[$id] = $found;
            }
        }

        return $best;
    }

    /** Words worth searching for in SQL (sizes like "100g" are too common). */
    public static function searchWords(string $itemName): array
    {
        return self::tokens($itemName)[0];
    }

    private static function classify(object $r, array $words, array $sizes, string $category): ?array
    {
        $listed = $r->product_name_raw ?? $r->product_name ?? null;

        if ($words) {
            foreach (array_filter([$r->product_name_raw ?? null, $r->product_name ?? null]) as $text) {
                [$w, $s] = self::tokens($text);
                if (array_diff($words, $w) !== []) {
                    continue;
                }
                if (array_diff($sizes, $s) !== []) {
                    return ['price' => null, 'match' => 'medium', 'matched_on' => 'size', 'matched_product' => $listed];
                }

                return [
                    'price' => $r->quoted_price !== null ? (float) $r->quoted_price : null,
                    // The listing's own match score can only lower our trust in it.
                    'match' => $r->product_match_score ?? 'high',
                    'matched_on' => 'name',
                    'matched_product' => $listed,
                ];
            }
        }

        if ($category !== '' && mb_strtolower(trim((string) ($r->category ?? ''))) === $category) {
            return ['price' => null, 'match' => 'low', 'matched_on' => 'category', 'matched_product' => $listed];
        }

        return null;
    }

    /** @return array{0: string[], 1: string[]} [words, sizes/numbers] */
    private static function tokens(string $text): array
    {
        $words = $sizes = [];
        foreach (preg_split('/[^\pL\pN]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) as $t) {
            if (preg_match('/^\d/', $t)) {
                $sizes[] = $t;
            } elseif (mb_strlen($t) >= 3) {
                $words[] = $t;
            }
        }

        return [array_values(array_unique($words)), array_values(array_unique($sizes))];
    }
}
