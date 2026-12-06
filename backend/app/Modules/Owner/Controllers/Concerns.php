<?php

namespace App\Modules\Owner\Controllers;

use App\Modules\Owner\Support\DateRange;
use DateTimeImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/** Shared by the Owner controllers: reading the "from" / "to" period from the query string. */
trait Concerns
{
    protected function range(Request $request): DateRange
    {
        $data = $request->validate(['from' => ['nullable', 'string'], 'to' => ['nullable', 'string']]);

        try {
            return DateRange::fromInput(
                $data['from'] ?? null,
                $data['to'] ?? null,
                new DateTimeImmutable('today'),
                (int) config('owner.default_range_days', 30),
                (int) config('owner.max_range_days', 366),
            );
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['from' => [$e->getMessage()]]);
        }
    }
}
