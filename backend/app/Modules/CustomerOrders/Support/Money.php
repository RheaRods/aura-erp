<?php

namespace App\Modules\CustomerOrders\Support;

/**
 * Money goes out as a string with two decimals, e.g. "450.00", as the contract says.
 * Sums are done in whole paise (45000 = ₹450.00), never in floating point.
 */
final class Money
{
    public static function format(mixed $amount): string
    {
        return self::fromPaise(self::toPaise($amount));
    }

    /** "450.00", "450.5", 450 or 450.5 -> paise. Anything else counts as 0. */
    public static function toPaise(mixed $amount): int
    {
        $s = trim((string) $amount);
        if (preg_match('/^(-?)(\d+)(?:\.(\d+))?$/', $s, $m) === 1) {
            $fraction = str_pad(substr($m[3] ?? '', 0, 3), 3, '0'); // one extra digit, to round
            $paise = (int) $m[2] * 100 + intdiv((int) $fraction + 5, 10);

            return $m[1] === '-' ? -$paise : $paise;
        }

        return is_numeric($amount) ? (int) round((float) $amount * 100) : 0;
    }

    public static function fromPaise(int $paise): string
    {
        $sign = $paise < 0 ? '-' : '';
        $p = abs($paise);

        return sprintf('%s%d.%02d', $sign, intdiv($p, 100), $p % 100);
    }
}
