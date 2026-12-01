<?php

namespace App\Modules\Procurement\Support;

use Carbon\CarbonImmutable;
use InvalidArgumentException;

/**
 * Adds business hours to a moment, e.g. "3 business hours after 6 PM Friday"
 * = 11 AM Saturday with 9:00–20:00, Mon–Sat. Config: procurement.business_hours.
 */
class BusinessHours
{
    private string $timezone;
    private int $startMinutes;
    private int $endMinutes;
    /** @var int[] ISO weekdays 1..7 */
    private array $days;

    public function __construct(?array $config = null)
    {
        $config ??= config('procurement.business_hours');
        $this->timezone = $config['timezone'];
        $this->startMinutes = self::toMinutes($config['start']);
        $this->endMinutes = self::toMinutes($config['end']);
        $this->days = array_values(array_filter($config['days'], fn ($d) => $d >= 1 && $d <= 7));

        if ($this->endMinutes <= $this->startMinutes) {
            throw new InvalidArgumentException('Business hours end must be after start.');
        }
        if ($this->days === []) {
            throw new InvalidArgumentException('At least one business day is required.');
        }
    }

    /** Deadline after $hours business hours from $from. Returned in UTC. */
    public function addHours(CarbonImmutable $from, float $hours): CarbonImmutable
    {
        $remaining = (int) round($hours * 60);
        $t = $this->alignToOpen($from->setTimezone($this->timezone));

        while ($remaining > 0) {
            $minutesLeftToday = $this->endMinutes - $this->minutesOfDay($t);
            if ($remaining <= $minutesLeftToday) {
                $t = $t->addMinutes($remaining);
                $remaining = 0;
            } else {
                $remaining -= $minutesLeftToday;
                $t = $this->nextOpen($t->addDay()->startOfDay());
            }
        }

        return $t->utc();
    }

    public function isOpen(CarbonImmutable $at): bool
    {
        $local = $at->setTimezone($this->timezone);
        $m = $this->minutesOfDay($local);

        return in_array($local->isoWeekday(), $this->days, true) && $m >= $this->startMinutes && $m < $this->endMinutes;
    }

    /** Move $t forward to the first open business minute (or keep it if open). */
    private function alignToOpen(CarbonImmutable $t): CarbonImmutable
    {
        if (in_array($t->isoWeekday(), $this->days, true)) {
            $m = $this->minutesOfDay($t);
            if ($m < $this->startMinutes) {
                return $t->startOfDay()->addMinutes($this->startMinutes);
            }
            if ($m < $this->endMinutes) {
                return $t->second(0)->microsecond(0);
            }
        }

        return $this->nextOpen($t->addDay()->startOfDay());
    }

    /** First opening time on or after the given day start. */
    private function nextOpen(CarbonImmutable $dayStart): CarbonImmutable
    {
        for ($i = 0; $i < 8; $i++) {
            $day = $dayStart->addDays($i);
            if (in_array($day->isoWeekday(), $this->days, true)) {
                return $day->startOfDay()->addMinutes($this->startMinutes);
            }
        }
        throw new InvalidArgumentException('No business day found.');
    }

    private function minutesOfDay(CarbonImmutable $t): int
    {
        return $t->hour * 60 + $t->minute;
    }

    private static function toMinutes(string $hhmm): int
    {
        [$h, $m] = array_map('intval', explode(':', $hhmm) + [1 => 0]);

        return $h * 60 + $m;
    }
}
