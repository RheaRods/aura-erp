<?php

namespace App\Modules\Procurement\Services\Agents;

use App\Modules\Procurement\Support\AgentsUnavailable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

/**
 * Second check of everything the agents service returns, independent of the
 * Python one. Only known fields come out; scores and confidence of a ranking
 * are never read from here. Anything wrong = AgentsUnavailable (manual mode).
 */
final class AgentOutput
{
    public const REVIEW_BELOW = 0.7;
    public const INTENTS = ['confirm', 'decline', 'counter', 'partial', 'question', 'unclear'];

    public static function meta(mixed $meta): array
    {
        return self::check($meta, [
            'agent' => ['required', 'string', 'max:60'],
            'model' => ['required', 'string', 'max:120'],
            'fake' => ['required', 'boolean'],
            'generated_at' => ['required', 'date'],
            'duration_ms' => ['required', 'integer', 'min:0'],
            'dropped_statements' => ['required', 'integer', 'min:0'],
        ]);
    }

    /** @return array<int, array> supplier_id => analysis */
    public static function performance(array $result, array $supplierIds): array
    {
        $out = self::check($result, [
            'suppliers' => ['required', 'array', 'max:10'],
            'suppliers.*.supplier_id' => ['required', 'integer', 'distinct'],
            'suppliers.*.flag' => ['required', 'in:green,amber,red'],
            'suppliers.*.reasons' => ['required', 'array', 'min:1', 'max:4'],
            'suppliers.*.reasons.*' => ['required', 'string', 'max:400'],
            'suppliers.*.patterns' => ['present', 'array', 'max:3'],
            'suppliers.*.patterns.*.type' => ['required', 'in:improving,declining,seasonal_delays,brand_substitution,damage,consistent,other'],
            'suppliers.*.patterns.*.note' => ['required', 'string', 'max:400'],
            'suppliers.*.data_gaps' => ['present', 'array', 'max:4'],
            'suppliers.*.data_gaps.*' => ['required', 'string', 'max:400'],
        ])['suppliers'];
        self::ensure(self::same(array_column($out, 'supplier_id'), $supplierIds), 'analysis does not cover the given suppliers');

        return array_column($out, null, 'supplier_id');
    }

    public static function selection(array $result, array $supplierIds, array $codeTop3): array
    {
        $out = self::check($result, [
            'picks' => ['required', 'array', 'min:1', 'max:3'],
            'picks.*.rank' => ['required', 'integer', 'min:1', 'max:3', 'distinct'],
            'picks.*.supplier_id' => ['required', 'integer', 'distinct'],
            'picks.*.rationale' => ['required', 'string', 'max:900'],
            'picks.*.caution' => ['present', 'nullable', 'string', 'max:400'],
            'left_out' => ['present', 'array', 'max:10'],
            'left_out.*.supplier_id' => ['required', 'integer', 'distinct'],
            'left_out.*.reason' => ['required', 'string', 'max:400'],
            'difference_reason' => ['present', 'nullable', 'string', 'max:900'],
        ]);
        usort($out['picks'], fn ($a, $b) => $a['rank'] <=> $b['rank']);
        $picked = array_column($out['picks'], 'supplier_id');

        self::ensure(array_column($out['picks'], 'rank') === range(1, min(3, count($supplierIds))), 'ranks are not 1, 2, 3');
        self::ensure(array_diff($picked, $supplierIds) === [], 'picked a supplier that is not a candidate');
        self::ensure(self::same([...$picked, ...array_column($out['left_out'], 'supplier_id')], $supplierIds), 'left_out does not cover the rest');
        self::ensure($picked === array_values($codeTop3) || filled($out['difference_reason']), 'differs from the code ranking without a reason');

        return $out;
    }

    public static function emailDraft(array $result, string $poNumber): array
    {
        $out = self::check($result, [
            'subject' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:10000'],
        ]);
        self::ensure(str_contains($out['subject'], $poNumber) && str_contains($out['body'], $poNumber), 'draft without the PO number');

        return $out;
    }

    /** needs_review is worked out again here; the service can only make it stricter. */
    public static function classification(array $result, string $text): array
    {
        $out = self::check($result, [
            'intent' => ['required', 'in:'.implode(',', self::INTENTS)],
            'counter_price' => ['present', 'nullable', 'numeric', 'gt:0', 'max:10000000'],
            'counter_qty' => ['present', 'nullable', 'numeric', 'gt:0', 'max:1000000'],
            'new_delivery_date' => ['present', 'nullable', 'date_format:Y-m-d'],
            'confidence' => ['required', 'numeric', 'between:0,1'],
            'summary' => ['required', 'string', 'max:400'],
            'needs_review' => ['required', 'boolean'],
            'review_reasons' => ['present', 'array', 'max:12'],
            'review_reasons.*' => ['required', 'string', 'max:300'],
        ]);

        preg_match_all('/\d[\d,]*(?:\.\d+)?/', $text, $m);
        $said = array_map(fn ($n) => (float) str_replace(',', '', $n), $m[0]);
        foreach (['counter_price', 'counter_qty'] as $key) {
            self::ensure($out[$key] === null || in_array((float) $out[$key], $said, true), "{$key} is not in the message");
        }
        $out['needs_review'] = $out['needs_review'] || $out['intent'] === 'unclear' || $out['confidence'] < self::REVIEW_BELOW;

        return $out;
    }

    private static function check(mixed $data, array $rules): array
    {
        $validator = Validator::make(is_array($data) ? $data : [], $rules);
        self::ensure(! $validator->fails(), implode(' ', array_slice($validator->errors()->all(), 0, 3)));

        return $validator->validated();
    }

    private static function ensure(bool $ok, string $problem): void
    {
        if (! $ok) {
            Log::warning('Agents answer rejected', ['problem' => $problem]);
            throw new AgentsUnavailable('The AI gave an unusable answer.');
        }
    }

    private static function same(array $a, array $b): bool
    {
        sort($a);
        sort($b);

        return $a === $b;
    }
}
