<?php

namespace App\Modules\CustomerOrders\Support;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Thrown from a service when the answer is a contract error (409 not_enough_stock,
 * 422 client_ref_reused...). Laravel calls render(), so the app gets the contract's shape.
 * Thrown inside a DB transaction, it also rolls everything back: nothing is half saved.
 */
class ApiException extends RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $error,
        string $message,
        public readonly array $details = [],
    ) {
        parent::__construct($message);
    }

    public function render(): JsonResponse
    {
        return ApiError::make($this->status, $this->error, $this->getMessage(), $this->details);
    }
}
