<?php

namespace App\Modules\Ocr\Services;

/**
 * 3-way match: PO (what we ordered) vs goods receipts (what arrived) vs invoice (what is billed).
 * Pure PHP, no database. Port of frontend/src/modules/ocr/lib/match.ts - keep the two the same.
 *
 * Rules (always code, never AI):
 *   1. A bill row must be on the PO (otherwise: not_on_po)
 *   2. Something usable must have been received (otherwise: not_received)
 *   3. Billed qty <= min(received - already billed, ordered - already billed), otherwise qty_mismatch with the rupee excess
 *   4. Billed rate = PO rate within 1 paisa, otherwise rate_mismatch (a higher rate adds to the excess)
 *
 * A PO line is an array: id, line_number, item_description, quantity, unit_price, product_id,
 *   received (usable), delivered, damaged, billed (on EARLIER invoices).
 * A row result is an array: status, note, po_quantity, received_quantity, po_rate, excess_amount, progress, remaining.
 */
class ThreeWayMatcher
{
    private const TOL = 0.0005;

    public function emptyRow(): array
    {
        return [
            'status' => 'not_matched', 'note' => null, 'po_quantity' => null, 'received_quantity' => null,
            'po_rate' => null, 'excess_amount' => null, 'progress' => null, 'remaining' => null,
        ];
    }

    /**
     * Same result as JavaScript's n.toFixed($d): rounds the exact stored binary value, so 149.975 gives 149.97
     * (PHP's own number_format would say 149.98). This keeps the notes identical to the ones the screen shows.
     */
    public static function fixed(float $n, int $d): string
    {
        $neg = $n < 0;
        $s = sprintf('%.'.($d + 25).'f', abs($n));
        [$int, $frac] = explode('.', $s);
        $keep = substr($frac, 0, $d);
        $roundUp = (int) $frac[$d] >= 5;   // half rounds up, like JS
        $digits = ltrim($int.$keep, '0') ?: '0';
        if ($roundUp) {
            $digits = self::incrementDigits($int.$keep);
        }
        $digits = str_pad(ltrim($digits, '0'), $d + 1, '0', STR_PAD_LEFT);
        $out = $d > 0 ? substr($digits, 0, -$d).'.'.substr($digits, -$d) : $digits;

        return ($neg && (float) $out != 0.0 ? '-' : '').$out;
    }

    private static function incrementDigits(string $digits): string
    {
        $i = strlen($digits) - 1;
        while ($i >= 0) {
            if ($digits[$i] === '9') {
                $digits[$i] = '0';
                $i--;
            } else {
                $digits[$i] = (string) ((int) $digits[$i] + 1);

                return $digits;
            }
        }

        return '1'.$digits;
    }

    public static function money(float $n): string
    {
        return '₹'.self::fixed($n, 2);
    }

    public static function qty(float $n): string
    {
        if (floor($n) == $n) {
            return (string) (int) $n;
        }

        return rtrim(rtrim(self::fixed($n, 3), '0'), '.');
    }

    /** @param array{quantity: float|int|null, rate: float|int|null} $item */
    public function compareRow(array $item, ?array $line, bool $poChosen): array
    {
        if (! $poChosen) {
            return $this->emptyRow();
        }
        if ($line === null) {
            return ['status' => 'not_on_po', 'note' => 'This item is not on the selected PO.'] + $this->emptyRow();
        }

        $base = ['po_quantity' => $line['quantity'], 'received_quantity' => $line['received'], 'po_rate' => $line['unit_price']];

        // nothing usable arrived
        if ($line['received'] <= 0) {
            $note = ($line['delivered'] > 0 && $line['damaged'] > 0)
                ? 'All '.self::qty($line['delivered']).' delivered were damaged, so nothing was accepted.'
                : 'Nothing has been received for this PO line yet.';

            return ['status' => 'not_received', 'note' => $note] + $base + $this->emptyRow();
        }

        $q = $item['quantity'] === null ? null : (float) $item['quantity'];
        $rate = $item['rate'] === null ? null : (float) $item['rate'];
        $leftToBill = max(0, $line['received'] - $line['billed']);   // accepted, not yet billed
        $leftOnOrder = max(0, $line['quantity'] - $line['billed']);  // ordered, not yet billed
        $allowed = min($leftToBill, $leftOnOrder);

        $problems = [];
        $status = 'matched';
        $excess = 0.0;

        if ($q === null || ! ($q > 0)) {
            $problems[] = 'Invoice quantity is missing.';
            $status = 'qty_mismatch';
        } elseif ($q > $allowed + self::TOL) {
            $status = 'qty_mismatch';
            $extra = $q - $allowed;
            if ($q > $leftToBill + self::TOL) {
                $parts = [self::qty($line['received']).' accepted'];
                if ($line['damaged'] > 0) {
                    $parts[] = self::qty($line['damaged']).' damaged';
                }
                if ($line['billed'] > 0) {
                    $parts[] = self::qty($line['billed']).' already billed on earlier invoices';
                }
                $problems[] = 'Billed '.self::qty($q).' but only '.self::qty($leftToBill).' left to bill ('.implode(', ', $parts).').';
            } else {
                $parts = [self::qty($line['quantity']).' ordered'];
                if ($line['billed'] > 0) {
                    $parts[] = self::qty($line['billed']).' already billed on earlier invoices';
                }
                $problems[] = 'Billed '.self::qty($q).' but only '.self::qty($leftOnOrder).' left on the order ('.implode(', ', $parts).').';
            }
            $extraAmount = $extra * $line['unit_price'];
            $excess += $extraAmount;
            $problems[] = self::qty($extra).' extra × '.self::money($line['unit_price']).' = '.self::money($extraAmount).'.';
        }

        if ($rate === null) {
            $problems[] = 'Invoice rate is missing.';
            if ($status === 'matched') {
                $status = 'rate_mismatch';
            }
        } elseif (abs($rate - $line['unit_price']) > 0.01) {
            $diff = $rate - $line['unit_price'];
            $problems[] = 'Billed rate '.self::money($rate).' but the PO rate is '.self::money($line['unit_price']).'.';
            if ($diff > 0 && $q !== null && $q > 0) {
                $units = min($q, $allowed > 0 ? $allowed : $q);
                $over = $diff * $units;
                $excess += $over;
                $problems[] = self::money($diff).' extra × '.self::qty($units).' = '.self::money($over).'.';
            }
            if ($status === 'matched') {
                $status = 'rate_mismatch';
            }
        }

        $billedTotal = $line['billed'] + (($q !== null && $q > 0) ? $q : 0);
        $remaining = max(0, $line['quantity'] - $billedTotal);
        $progress = 'Billed '.self::qty($billedTotal).' of '.self::qty($line['quantity']).' ordered'
            .($remaining > self::TOL ? ' · '.self::qty($remaining).' still to come' : ' · complete');

        return [
            'status' => $status,
            'note' => $problems ? implode(' ', $problems) : null,
            'excess_amount' => $excess > 0 ? round($excess, 2) : null,
            'progress' => $progress,
            'remaining' => $remaining,
        ] + $base + $this->emptyRow();
    }

    /**
     * Compare every bill row. Two rows on the same PO line are counted together,
     * so they cannot each pass alone and together bill more than what is allowed.
     *
     * @param  array<int, array{quantity: float|int|null, rate: float|int|null, po_line_id?: string|null}>  $items
     * @param  array<int, array>  $lines
     * @return array<int, array>
     */
    public function compareAll(array $items, array $lines, bool $poChosen): array
    {
        $byId = [];
        foreach ($lines as $l) {
            $byId[$l['id']] = $l;
        }
        $usedOnThisBill = [];
        $out = [];
        foreach ($items as $it) {
            $line = (! empty($it['po_line_id']) && isset($byId[$it['po_line_id']])) ? $byId[$it['po_line_id']] : null;
            if ($line === null) {
                $out[] = $this->compareRow($it, null, $poChosen);
                continue;
            }
            $before = $usedOnThisBill[$line['id']] ?? 0;
            $line['billed'] += $before;
            $out[] = $this->compareRow($it, $line, $poChosen);
            if ($it['quantity'] !== null && $it['quantity'] > 0) {
                $usedOnThisBill[$line['id']] = $before + $it['quantity'];
            }
        }

        return $out;
    }

    /** Overall result for the whole invoice: not_matched / matched / mismatch / needs_review. */
    public function invoiceStatus(array $rows, bool $poChosen, bool $anyNeedsReview): string
    {
        if (! $poChosen || count($rows) === 0) {
            return 'not_matched';
        }
        foreach ($rows as $r) {
            if ($r['status'] !== 'matched') {
                return 'mismatch';
            }
        }

        return $anyNeedsReview ? 'needs_review' : 'matched';
    }

    /** "Row 2: ...  | Row 5: ..." for every row that is not clean (null if all rows are fine). */
    public function problemNote(array $rows): ?string
    {
        $p = [];
        foreach ($rows as $i => $r) {
            if ($r['status'] !== 'matched' && $r['note']) {
                $p[] = 'Row '.($i + 1).': '.$r['note'];
            }
        }

        return $p ? implode(' | ', $p) : null;
    }
}
