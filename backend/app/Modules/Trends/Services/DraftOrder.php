<?php

namespace App\Modules\Trends\Services;

use DomainException;
use InvalidArgumentException;

/**
 * Pure rules for the draft order handed to Procurement (no database, easy to test).
 *
 * A draft order has NO supplier, price or PO number. New products have no product_id or SKU.
 * Each item keeps the quantity a person approved AND the quantity the AI first suggested.
 */
final class DraftOrder
{
    public const SCHEMA = 'aura.trend_draft_order.v1';
    public const MAX_QUANTITY = 100000;

    public const CSV_HEADER = ['draft_id', 'item_type', 'product_id', 'product_name', 'quantity', 'ai_suggested_quantity', 'trend_score', 'confidence', 'trend', 'note'];

    /** @return array<string,mixed> one draft item */
    public static function item(string $source, int $sourceId, ?int $productId, string $name, ?int $qty, ?int $aiQty, ?int $score, ?string $confidence, ?string $trend, ?string $note): array
    {
        if ($qty === null || $qty < 1) {
            throw new DomainException('"'.$name.'" has no approved quantity, so it cannot go into a draft order.');
        }

        return [
            'source' => $source,               // recommendation | idea
            'source_id' => $sourceId,
            'item_type' => $productId === null ? 'new_product' : 'existing_product',
            'product_id' => $productId,        // null for a new product: it is not in Item Master yet
            'product_name' => $name,
            'quantity' => $qty,
            'ai_suggested_quantity' => $aiQty,
            'trend_score' => $score,
            'confidence' => $confidence,
            'trend' => $trend,
            'note' => $note,
        ];
    }

    /** Add items; the same source item can only be in a draft once. */
    public static function add(array $items, array $new): array
    {
        $have = array_map(fn ($i) => $i['source'].':'.$i['source_id'], $items);
        foreach ($new as $n) {
            $key = $n['source'].':'.$n['source_id'];
            if (in_array($key, $have, true)) {
                throw new DomainException('"'.$n['product_name'].'" is already in this draft order.');
            }
            $have[] = $key;
            $items[] = $n;
        }

        return $items;
    }

    public static function setQuantity(array $items, string $source, int $sourceId, int $qty): array
    {
        if ($qty < 1 || $qty > self::MAX_QUANTITY) {
            throw new InvalidArgumentException('Quantity must be between 1 and '.self::MAX_QUANTITY.'.');
        }
        $found = false;
        foreach ($items as &$i) {
            if ($i['source'] === $source && $i['source_id'] === $sourceId) {
                $i['quantity'] = $qty;
                $found = true;
            }
        }
        unset($i);
        if (! $found) {
            throw new DomainException('That item is not in the draft order.');
        }

        return $items;
    }

    public static function remove(array $items, string $source, int $sourceId): array
    {
        $out = array_values(array_filter($items, fn ($i) => ! ($i['source'] === $source && $i['source_id'] === $sourceId)));
        if (count($out) === count($items)) {
            throw new DomainException('That item is not in the draft order.');
        }

        return $out;
    }

    /** The JSON document handed to Procurement. */
    public static function document(array $draft): array
    {
        return [
            'schema' => self::SCHEMA,
            'draft_id' => (int) $draft['draft_id'],
            'status' => $draft['status'],
            'created_by' => $draft['created_by'],
            'created_at' => $draft['created_at'],
            'exported_at' => $draft['exported_at'] ?? null,
            'items' => array_values($draft['items']),
            'item_count' => count($draft['items']),
            'total_quantity' => array_sum(array_column($draft['items'], 'quantity')),
            'notes' => 'Draft only. No supplier, price or purchase order number is included: Procurement finds vendors and creates the PO. Quantities were approved by a person; ai_suggested_quantity is the figure the agent first proposed. New products are not in Item Master and have no product_id.',
        ];
    }

    public static function csvCell(mixed $v): string
    {
        $s = (string) ($v ?? '');
        // Stop spreadsheet programs from running text that starts like a formula.
        return ($s !== '' && in_array($s[0], ['=', '+', '-', '@', "\t", "\r"], true)) ? "'".$s : $s;
    }

    /** @return list<list<string>> header + rows */
    public static function csvRows(array $draft): array
    {
        $rows = [self::CSV_HEADER];
        foreach ($draft['items'] as $i) {
            $rows[] = array_map([self::class, 'csvCell'], [
                $draft['draft_id'], $i['item_type'], $i['product_id'], $i['product_name'], $i['quantity'],
                $i['ai_suggested_quantity'], $i['trend_score'], $i['confidence'], $i['trend'], $i['note'],
            ]);
        }

        return $rows;
    }
}
