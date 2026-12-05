<?php

namespace App\Modules\Ocr\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** A problem the user can understand (duplicate bill, no PO, ...). Laravel turns it into a JSON error by itself. */
class OcrException extends RuntimeException
{
    public function __construct(string $message, private int $status = 422, private array $extra = [])
    {
        parent::__construct($message);
    }

    public function status(): int
    {
        return $this->status;
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()] + $this->extra, $this->status);
    }
}
