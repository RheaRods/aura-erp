<?php

namespace App\Modules\VendorDiscovery\Support;

/**
 * Small list of towns with APPROXIMATE centre points (latitude, longitude, 2-3 decimals).
 * Used only when a manager approves a web-found vendor, to fill suppliers.latitude / longitude
 * so Vendor Ranking can work out distance. A town that is not in the list gives null, never a guess.
 */
final class GoaTowns
{
    private const TOWNS = [
        'margao' => [15.273, 73.958], 'madgaon' => [15.273, 73.958], 'varca' => [15.226, 73.944],
        'colva' => [15.279, 73.922], 'benaulim' => [15.254, 73.931], 'curtorim' => [15.253, 73.989],
        'verna' => [15.358, 73.934], 'vasco' => [15.399, 73.811], 'vasco da gama' => [15.399, 73.811],
        'mormugao' => [15.399, 73.811], 'dabolim' => [15.381, 73.831], 'panaji' => [15.499, 73.828],
        'panjim' => [15.499, 73.828], 'porvorim' => [15.527, 73.818], 'mapusa' => [15.591, 73.809],
        'calangute' => [15.544, 73.755], 'ponda' => [15.403, 74.016], 'quepem' => [15.214, 74.077],
        'cuncolim' => [15.178, 73.994], 'canacona' => [15.010, 74.042], 'chaudi' => [15.010, 74.042],
        'bicholim' => [15.597, 73.951], 'pernem' => [15.722, 73.797], 'sanguem' => [15.228, 74.150],
        'valpoi' => [15.532, 74.137], 'fatorda' => [15.290, 73.980], 'navelim' => [15.296, 73.968],
        'chinchinim' => [15.200, 73.940], 'cavelossim' => [15.170, 73.940], 'old goa' => [15.501, 73.911],
        'karwar' => [14.814, 74.130], 'belagavi' => [15.850, 74.498], 'belgaum' => [15.850, 74.498],
    ];

    /** @return array{0: float, 1: float}|null */
    public static function coordinates(?string $city): ?array
    {
        $key = strtolower(trim((string) $city));

        return self::TOWNS[$key] ?? null;
    }
}
