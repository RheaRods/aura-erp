<?php

namespace App\Modules\Procurement\Support;

use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Race-safe document numbers: PR-2026-0007, PO-2026-0012.
 * Must run inside a DB transaction: a transaction-scoped advisory lock
 * serialises concurrent creators, so two requests never get the same number.
 */
class NumberGenerator
{
    public function requestNumber(): string
    {
        return $this->next('procurement_requests', 'request_number', 'PR');
    }

    public function poNumber(): string
    {
        return $this->next('purchase_orders', 'po_number', 'PO');
    }

    /** Next item_master SKU in the existing format (BB-27451). Locks, so it needs a transaction. */
    public function itemSku(): string
    {
        $this->lock('item_master', 'sku');

        return $this->previewItemSku();
    }

    /** The SKU the next item would get now (no lock: for display only). */
    public function previewItemSku(): string
    {
        $max = DB::table('item_master')->whereRaw("sku ~ '^BB-[0-9]{1,15}$'")->selectRaw('max(substr(sku, 4)::bigint) AS n')->value('n');

        return 'BB-'.(((int) $max) + 1);
    }

    private function lock(string $table, string $column): void
    {
        if (DB::transactionLevel() === 0) {
            throw new LogicException('NumberGenerator must be used inside a DB transaction.');
        }
        DB::select('SELECT pg_advisory_xact_lock(hashtext(?))', ["aura:{$table}:{$column}"]);
    }

    private function next(string $table, string $column, string $prefix): string
    {
        $this->lock($table, $column);

        $year = now()->year;
        $pattern = "{$prefix}-{$year}-";

        // Highest numeric suffix this year (ignores any malformed legacy values).
        // The start position is an int literal on purpose: a bound parameter
        // arrives as text, and substring(text FROM text) is a *regex* match.
        $start = strlen($pattern) + 1;
        $max = DB::table($table)
            ->where($column, 'like', $pattern.'%')
            ->selectRaw("max(NULLIF(regexp_replace(substring({$column} from {$start}), '[^0-9]', '', 'g'), '')::int) AS n")
            ->value('n');

        return $pattern.str_pad((string) (((int) $max) + 1), 4, '0', STR_PAD_LEFT);
    }
}
