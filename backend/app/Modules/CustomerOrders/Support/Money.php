<?php

namespace App\Modules\CustomerOrders\Support;

/** Money goes out as a string with two decimals, e.g. "450.00", as the contract says. */
final class Money
{
    public static function format(mixed $amount): string
    {
        return number_format(round((float) $amount, 2), 2, '.', '');
    }
}
