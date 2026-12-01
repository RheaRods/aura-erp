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

    private function next(string $table, string $column, string $prefix): string
    {
        if (DB::transactionLevel() === 0) {
            throw new LogicException('NumberGenerator must be used inside a DB transaction.');
        }

        $year = now()->year;
        $pattern = "{$prefix}-{$year}-";

        DB::select('SELECT pg_advisory_xact_lock(hashtext(?))', ["aura:{$table}:{$column}"]);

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
