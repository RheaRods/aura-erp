<?php

namespace Tests\Unit\Owner;

use App\Modules\Owner\Support\DateRange;
use DateTimeImmutable;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

/** The report period: plain PHP, no database, no clock (today is passed in). */
class DateRangeTest extends TestCase
{
    private function today(): DateTimeImmutable
    {
        return new DateTimeImmutable('2026-12-06 15:30:00');
    }

    public function test_no_dates_means_the_last_30_days_ending_today(): void
    {
        $r = DateRange::fromInput(null, null, $this->today());

        $this->assertSame('2026-11-07', $r->fromDate());
        $this->assertSame('2026-12-06', $r->toDate());
        $this->assertSame(30, $r->days());
    }

    public function test_only_from_given_ends_today(): void
    {
        $r = DateRange::fromInput('2026-12-01', null, $this->today());

        $this->assertSame('2026-12-01', $r->fromDate());
        $this->assertSame('2026-12-06', $r->toDate());
        $this->assertSame(6, $r->days());
    }

    public function test_both_ends_are_included(): void
    {
        $this->assertSame(1, DateRange::fromInput('2026-12-06', '2026-12-06', $this->today())->days());
        $this->assertSame(31, DateRange::fromInput('2026-12-01', '2026-12-31', $this->today())->days());
    }

    public function test_previous_period_is_the_same_length_directly_before(): void
    {
        $p = DateRange::fromInput('2026-12-01', '2026-12-10', $this->today())->previous();

        $this->assertSame('2026-11-21', $p->fromDate());
        $this->assertSame('2026-11-30', $p->toDate());
        $this->assertSame(10, $p->days());
    }

    public function test_from_after_to_is_refused(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DateRange::fromInput('2026-12-10', '2026-12-01', $this->today());
    }

    public function test_a_period_longer_than_the_limit_is_refused(): void
    {
        $this->expectException(InvalidArgumentException::class);
        DateRange::fromInput('2025-01-01', '2026-12-01', $this->today(), 30, 366);
    }

    public function test_exactly_the_limit_is_allowed(): void
    {
        $r = DateRange::fromInput('2026-01-01', '2026-12-31', $this->today(), 30, 365);

        $this->assertSame(365, $r->days());
    }

    public function test_dates_that_do_not_exist_are_refused(): void
    {
        foreach (['2026-02-30', '2026-13-01', '06/12/2026', 'yesterday', '2026-1-5'] as $bad) {
            try {
                DateRange::fromInput($bad, null, $this->today());
                $this->fail("{$bad} should have been refused");
            } catch (InvalidArgumentException) {
                $this->addToAssertionCount(1);
            }
        }
    }
}
