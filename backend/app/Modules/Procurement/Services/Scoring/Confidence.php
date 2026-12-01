<?php

namespace App\Modules\Procurement\Services\Scoring;

/**
 * Confidence 0–1 in the ranking of ONE candidate, computed in code (never by
 * an LLM). Parts:
 *  - depth:       how many past orders the scores rest on
 *  - consistency: how steady their delivery delays are
 *  - coverage:    share of the score weights that had data
 *  - gap:         how clearly it beats the next candidate
 * new_item requests are capped (no history for the exact product).
 */
final class Confidence
{
    public function __construct(private readonly array $cfg) {}

    /** @return array{value: float, parts: array<string, float>} */
    public function compute(int $orders, array $delayDays, float $coverage, ?float $gapPoints, string $requestType): array
    {
        $c = $this->cfg;

        $depth = min(1.0, $orders / max(1, $c['full_depth_orders']));

        if ($orders === 0) {
            $consistency = 0.0;
        } elseif (count($delayDays) < 2) {
            $consistency = 0.5; // can't tell from a single order
        } else {
            $consistency = 1.0 - min(1.0, self::stdev($delayDays) / 5.0); // 5+ days of spread = inconsistent
        }

        $gap = $gapPoints === null ? 0.5 : max(0.0, min(1.0, $gapPoints / max(1, $c['full_gap_points'])));

        $parts = [
            'depth' => round($depth, 3),
            'consistency' => round($consistency, 3),
            'coverage' => round($coverage, 3),
            'gap' => round($gap, 3),
        ];
        $w = $c['weights'];
        $value = $depth * $w['depth'] + $consistency * $w['consistency'] + $coverage * $w['coverage'] + $gap * $w['gap'];
        $value /= array_sum($w);

        if ($requestType === 'new_item') {
            $value = min($value, $c['new_item_cap']);
        }

        return ['value' => round(max(0.0, min(1.0, $value)), 2), 'parts' => $parts];
    }

    public static function stdev(array $values): float
    {
        $n = count($values);
        if ($n < 2) {
            return 0.0;
        }
        $mean = array_sum($values) / $n;

        return sqrt(array_sum(array_map(fn ($v) => ($v - $mean) ** 2, $values)) / ($n - 1));
    }
}
