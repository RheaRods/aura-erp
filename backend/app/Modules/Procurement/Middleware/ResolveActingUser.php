<?php

namespace App\Modules\Procurement\Middleware;

use App\Modules\Procurement\Support\ActingUser;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolves the acting user once per request and binds it in the container,
 * so services just type-hint ActingUser.
 *
 * Use "procurement.acting-user" on read routes (resolves, never blocks) and
 * "procurement.acting-user:required" on write routes (403 if not configured).
 * Swap the resolution for real auth later; nothing else changes.
 */
class ResolveActingUser
{
    public function handle(Request $request, Closure $next, string $mode = 'optional'): Response
    {
        $acting = ActingUser::fromConfig();
        app()->instance(ActingUser::class, $acting);

        if ($mode === 'required' && ! $acting->isConfigured()) {
            return response()->json([
                'message' => 'No acting user: '.$acting->problem(),
            ], 403);
        }

        return $next($request);
    }
}
