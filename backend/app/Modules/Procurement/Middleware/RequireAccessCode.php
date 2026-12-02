<?php

namespace App\Modules\Procurement\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Keeps strangers out of an online backend until the shared app login lands:
 * everyone shares one code (PROCUREMENT_ACCESS_CODE), sent as X-Access-Code.
 * Not needed on a developer's computer (APP_ENV=local). Anywhere else, no code
 * or a short one means closed, never open. Supplier links don't pass here.
 */
class RequireAccessCode
{
    private const MIN_LENGTH = 12; // too long to guess, so no attempt counter is needed

    public function handle(Request $request, Closure $next): Response
    {
        $code = (string) config('procurement.access_code');

        if ($code === '' && app()->environment('local', 'testing')) {
            return $next($request);
        }
        if (strlen($code) < self::MIN_LENGTH) {
            return response()->json(['message' => 'This backend is closed: set PROCUREMENT_ACCESS_CODE to at least '.self::MIN_LENGTH.' characters.'], 503);
        }
        if (! hash_equals($code, (string) $request->header('X-Access-Code'))) {
            return response()->json(['message' => 'Enter the access code to open Procurement.'], 401);
        }

        return $next($request);
    }
}
