<?php

namespace App\Modules\Ocr\Services;

use Illuminate\Support\Facades\DB;

/**
 * "Is this bill already saved?"  Same bill number (spaces, dashes, slashes and capitals ignored) in the same
 * April-March financial year. Rejected bills are ignored, so a corrected bill with the same number can come in again.
 */
class DuplicateService
{
    /** INV/001, inv 001 and Inv-001 are the same bill. */
    public static function normalize(?string $number): string
    {
        return preg_replace('/[^A-Z0-9]/', '', strtoupper((string) $number)) ?? '';
    }

    /** Indian financial year of a date (2026-05-10 and 2027-02-01 are both FY 2026); null if the date is unknown. */
    public static function financialYear(?string $date): ?int
    {
        if (! $date || ($t = strtotime($date)) === false) {
            return null;
        }

        return (int) date('n', $t) >= 4 ? (int) date('Y', $t) : (int) date('Y', $t) - 1;
    }

    /**
     * Saved invoices with this bill number (same financial year when both dates are known).
     * The caller decides which supplier it is (by id when saving, by name when a bill was just scanned).
     *
     * @return array<int, array{invoice_id: int, uploaded_at: ?string, supplier_id: int, supplier: string, bill_number: string}>
     */
    public function lookup(string $billNumber, ?string $billDate, ?int $supplierId = null): array
    {
        $norm = self::normalize($billNumber);
        if ($norm === '') {
            return [];
        }
        $rows = DB::table('invoices as i')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'i.supplier_id')
            ->where('i.payment_status', '<>', 'rejected')
            ->whereRaw("regexp_replace(upper(coalesce(i.invoice_number, '')), '[^A-Z0-9]', '', 'g') = ?", [$norm])
            ->when($supplierId !== null, fn ($q) => $q->where('i.supplier_id', $supplierId))
            ->get(['i.invoice_id', 'i.uploaded_at', 'i.supplier_id', 'i.invoice_number', 'i.invoice_date', 's.name as supplier']);

        $year = self::financialYear($billDate);
        $out = [];
        foreach ($rows as $r) {
            $other = self::financialYear($r->invoice_date);
            if ($year !== null && $other !== null && $year !== $other) {
                continue;   // same number, different financial year: a different bill
            }
            $out[] = [
                'invoice_id' => (int) $r->invoice_id,
                'uploaded_at' => $r->uploaded_at,
                'supplier_id' => (int) $r->supplier_id,
                'supplier' => $r->supplier ?? 'Unknown supplier',
                'bill_number' => $r->invoice_number,
            ];
        }

        return $out;
    }
}
