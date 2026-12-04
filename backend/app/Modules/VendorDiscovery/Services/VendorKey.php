<?php

namespace App\Modules\VendorDiscovery\Services;

/**
 * How we decide two vendor records are "the same vendor". Mirrors the Python
 * agent (agents/vendor_discovery/normalize.py), so both sides agree.
 */
final class VendorKey
{
    /** 'https://www.Example.com/a?b' => 'example.com'; null when it isn't a usable host. */
    public static function domain(?string $urlOrDomain): ?string
    {
        $s = strtolower(trim((string) $urlOrDomain));
        if ($s === '') {
            return null;
        }
        if (! str_contains($s, '://')) {
            $s = 'https://'.$s;
        }
        $host = parse_url($s, PHP_URL_HOST);
        if (! is_string($host)) {
            return null;
        }
        $host = preg_replace('/^www\./', '', $host);

        return str_contains($host, '.') ? $host : null;
    }

    /** Lowercase, no punctuation, no legal or generic words ("Goa Foods Pvt. Ltd." => "goa foods"). */
    public static function name(?string $name): string
    {
        $s = preg_replace('/[^a-z0-9 ]+/', ' ', strtolower((string) $name));
        $s = preg_replace('/\b(pvt|private|ltd|limited|llp|inc|co|company|traders?|enterprises?|distributors?|suppliers?|wholesalers?|and|the)\b/', ' ', $s);

        return trim(preg_replace('/\s+/', ' ', $s));
    }
}
