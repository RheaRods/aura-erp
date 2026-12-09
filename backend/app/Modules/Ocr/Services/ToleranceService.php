<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\DB;

/**
 * The small shortage a business accepts without chasing the supplier (SAP calls it an underdelivery tolerance).
 *
 * It is set by the OWNER, in table tolerance_settings, as a fixed number of units or a percentage, for everything,
 * for one category, or for one product. The most specific active setting wins: product, then category, then global.
 *
 * A tolerance NEVER means the missing goods arrived. The shortage is still recorded, nothing is added to stock,
 * and whether the bill is paid in full is still a decision somebody makes.
 * Quantity tolerance has nothing to do with price tolerance; this class only deals with quantity.
 */
class ToleranceService
{
    /** Every setting, most specific first, for the owner's screen. */
    public function all(): array
    {
        return DB::table('tolerance_settings')->orderByRaw("case scope when 'product' then 1 when 'category' then 2 else 3 end")
            ->orderBy('scope_value')->get()->map(fn ($r) => [
                'tolerance_id' => (int) $r->tolerance_id,
                'scope' => $r->scope,
                'scope_value' => $r->scope_value,
                'tolerance_type' => $r->tolerance_type,
                'tolerance_value' => (float) $r->tolerance_value,
                'is_active' => (bool) $r->is_active,
                'note' => $r->note,
                'updated_by' => $r->updated_by,
                'updated_at' => $r->updated_at,
            ])->all();
    }

    /** Adds a setting, or changes the one already covering that scope. Owner only. */
    public function save(array $data, ?string $by): array
    {
        $scope = $data['scope'];
        $value = $scope === 'global' ? null : trim((string) $data['scope_value']);
        if ($scope !== 'global' && $value === '') {
            throw new OcrException('Say which category or product this tolerance is for.');
        }
        if ($data['tolerance_type'] === 'percentage' && $data['tolerance_value'] > 100) {
            throw new OcrException('A percentage tolerance cannot be more than 100.');
        }

        $existing = DB::table('tolerance_settings')->where('scope', $scope)
            ->when($value === null, fn ($q) => $q->whereNull('scope_value'), fn ($q) => $q->where('scope_value', $value))
            ->where('is_active', true)->first();

        $row = [
            'scope' => $scope, 'scope_value' => $value,
            'tolerance_type' => $data['tolerance_type'],
            'tolerance_value' => (float) $data['tolerance_value'],
            'note' => $data['note'] ?? null,
            'updated_by' => $by,
            'updated_at' => now()->toDateTimeString(),
        ];
        if ($existing) {
            DB::table('tolerance_settings')->where('tolerance_id', $existing->tolerance_id)->update($row);
        } else {
            DB::table('tolerance_settings')->insert($row + ['is_active' => true, 'created_at' => now()->toDateTimeString()]);
        }

        return $this->all();
    }

    /** Switches a setting off. The global one cannot be removed; set it to 0 instead. */
    public function disable(int $id, ?string $by): array
    {
        $row = DB::table('tolerance_settings')->where('tolerance_id', $id)->first();
        if (! $row) {
            throw new OcrException('That tolerance setting was not found.', 404);
        }
        if ($row->scope === 'global') {
            throw new OcrException('The overall tolerance cannot be removed. Set it to 0 to follow up on every shortage.');
        }
        DB::table('tolerance_settings')->where('tolerance_id', $id)
            ->update(['is_active' => false, 'updated_by' => $by, 'updated_at' => now()->toDateTimeString()]);

        return $this->all();
    }

    /**
     * How many units may be short on ONE PO line before a follow-up starts.
     * Returns ['units' => float, 'type' => 'quantity|percentage', 'value' => float, 'scope' => '...', 'label' => '...'].
     * The tolerance is worked out per line, so an over-delivery of one product can never hide a shortage of another.
     */
    public function forLine(?int $productId, float $orderedQty): array
    {
        $settings = DB::table('tolerance_settings')->where('is_active', true)->get();
        if ($settings->isEmpty()) {
            return ['units' => 0.0, 'type' => 'quantity', 'value' => 0.0, 'scope' => 'none', 'label' => 'no tolerance set'];
        }

        $category = null;
        if ($productId !== null) {
            $category = DB::table('item_master')->where('product_id', $productId)->value('category');
        }

        $pick = null;
        foreach (['product', 'category', 'global'] as $scope) {
            foreach ($settings as $s) {
                if ($s->scope !== $scope) {
                    continue;
                }
                if ($scope === 'product' && (string) $s->scope_value !== (string) $productId) {
                    continue;
                }
                if ($scope === 'category' && ($category === null || strcasecmp((string) $s->scope_value, (string) $category) !== 0)) {
                    continue;
                }
                $pick = $s;
                break 2;
            }
        }
        if (! $pick) {
            return ['units' => 0.0, 'type' => 'quantity', 'value' => 0.0, 'scope' => 'none', 'label' => 'no tolerance set'];
        }

        $value = (float) $pick->tolerance_value;
        $units = $pick->tolerance_type === 'percentage' ? $orderedQty * $value / 100 : $value;
        $label = $pick->tolerance_type === 'percentage'
            ? rtrim(rtrim(number_format($value, 2, '.', ''), '0'), '.').'% of '.rtrim(rtrim(number_format($orderedQty, 2, '.', ''), '0'), '.')
            : rtrim(rtrim(number_format($value, 2, '.', ''), '0'), '.').' unit(s)';

        return ['units' => round($units, 4), 'type' => $pick->tolerance_type, 'value' => $value,
            'scope' => $pick->scope, 'scope_value' => $pick->scope_value, 'label' => $label];
    }
}