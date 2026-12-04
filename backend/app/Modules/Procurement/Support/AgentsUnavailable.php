<?php

namespace App\Modules\Procurement\Support;

/**
 * The agents service is down, too slow, or answered with something unusable.
 * Rendered as 503 with a message for the user; every screen then works by hand.
 */
class AgentsUnavailable extends ProcurementException
{
    public function __construct(public readonly string $reason)
    {
        parent::__construct("AI unavailable – manual mode. {$reason}", 503);
    }
}
