<?php

namespace App\Modules\CustomerOrders\Support;

use Illuminate\Http\JsonResponse;

/**
 * Every error the customer app gets has one shape:
 *     {"error": "not_enough_stock", "message": "Only 2 left of Rice 5kg", "details": {...}}
 * "message" is shown to the person; "error" is for the app's code.
 */
final class ApiError
{
    public static function make(int $status, string $error, string $message, array $details = []): JsonResponse
    {
        $body = ['error' => $error, 'message' => $message];
        if ($details !== []) {
            $body['details'] = $details;
        }

        return response()->json($body, $status);
    }

    /** 422 for one field, so the app can show the message under that box. */
    public static function field(string $field, string $message, string $error = 'invalid'): JsonResponse
    {
        return self::make(422, $error, $message, ['field' => $field]);
    }
}
