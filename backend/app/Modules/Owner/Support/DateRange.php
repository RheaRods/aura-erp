<?php

namespace App\Modules\Owner\Support;

use DateInterval;
use DateTimeImmutable;
use InvalidArgumentException;

/**
 * The period a report covers: whole days, both ends included (from 00:00 of the first day to the end of the last).
 * Pure PHP so it can be tested without Laravel. The controller turns an InvalidArgumentException into a 422.
 */
final class DateRange
{
    private function __construct(
        public readonly DateTimeImmutable $from,
        public readonly DateTimeImmutable $to,
    ) {}

    /**
     * @param  ?string  $from  Y-m-d or null
     * @param  ?string  $to  Y-m-d or null
     * @param  DateTimeImmutable  $today  injected so tests do not depend on the clock
     */
    public static function fromInput(?string $from, ?string $to, DateTimeImmutable $today, int $defaultDays = 30, int $maxDays = 366): self
    {
        $end = ($to === null || $to === '') ? $today->setTime(0, 0) : self::parse($to, 'to');
        $start = ($from === null || $from === '')
            ? $end->sub(new DateInterval('P'.max(1, $defaultDays - 1).'D'))
            : self::parse($from, 'from');

        if ($start > $end) {
            throw new InvalidArgumentException('"from" must not be after "to".');
        }
        if ($start->diff($end)->days + 1 > $maxDays) {
            throw new InvalidArgumentException("A report can cover at most {$maxDays} days.");
        }

        return new self($start, $end);
    }

    /** The same number of days directly before this period (used for "vs previous period"). */
    public function previous(): self
    {
        $days = $this->days();

        return new self($this->from->sub(new DateInterval("P{$days}D")), $this->from->sub(new DateInterval('P1D')));
    }

    public function days(): int
    {
        return $this->from->diff($this->to)->days + 1;
    }

    public function fromDate(): string
    {
        return $this->from->format('Y-m-d');
    }

    public function toDate(): string
    {
        return $this->to->format('Y-m-d');
    }

    private static function parse(string $value, string $name): DateTimeImmutable
    {
        $d = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        if ($d === false || $d->format('Y-m-d') !== $value) {
            throw new InvalidArgumentException("\"{$name}\" must be a date written YYYY-MM-DD.");
        }

        return $d;
    }
}
