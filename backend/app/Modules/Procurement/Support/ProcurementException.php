<?php

namespace App\Modules\Procurement\Support;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * A business-rule violation (wrong status, over the approval limit, ...).
 * Rendered as 422 with a human-readable message, never a 500.
 */
class ProcurementException extends RuntimeException
{
    public function __construct(string $message, private readonly int $status = 422)
    {
        parent::__construct($message);
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
