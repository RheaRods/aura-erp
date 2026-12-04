<?php

namespace App\Modules\Trends\Services;

/**
 * Shapes approved recommendations for Procurement (JSON list and CSV).
 * Pure functions, no database.
 */
final class ApprovedQueue
{
    public const CSV_HEADER = [
        'recommendation_id', 'product_id', 'product_name', 'approved_quantity', 'priority',
        'trend_keywords', 'reason', 'approved_by', 'approved_at', 'run_id', 'quantity_was_edited',
    ];

    /** @param array<string,mixed> $row a decoded ai_recommendations row (payload_json already an array) */
    public static function toRecord(array $row): array
    {
        $payload = $row['payload_json'] ?? [];
        $approval = null;
        foreach (array_reverse($payload['history'] ?? []) as $entry) {
            if (($entry['to_status'] ?? '') === 'approved') {
                $approval = $entry;
                break;
            }
        }

        return [
            'recommendation_id' => (int) $row['recommend_id'],
            'product_id' => $row['product_id'] !== null ? (int) $row['product_id'] : null,
            'product_name' => (string) $row['product_name'],
            'approved_quantity' => $row['recommend_qty'] !== null ? (int) $row['recommend_qty'] : null,
            'priority' => (string) $row['priority'],
            'trend_keywords' => implode('; ', $payload['keywords'] ?? []),
            'reason' => (string) $row['reason'],
            'approved_by' => $approval['by'] ?? '',
            'approved_at' => $approval['at'] ?? '',
            'run_id' => $payload['run_id'] ?? '',
            'quantity_was_edited' => ! empty($row['edited']) ? 'yes' : 'no',
        ];
    }

    /** A spreadsheet treats a cell starting with = + - @ as a formula. Defuse it. */
    public static function csvSafe(mixed $value): string
    {
        $text = (string) $value;
        if ($text !== '' && in_array($text[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            return "'".$text;
        }

        return $text;
    }

    public static function csvLine(array $record): array
    {
        return array_map([self::class, 'csvSafe'], array_values($record));
    }
}