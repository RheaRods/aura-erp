<?php

namespace App\Modules\Owner\Middleware;

use App\Modules\Procurement\Support\ActingUser;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The Owner Console is for the owner (role "admin"). The server decides this, not the browser: hiding a menu item in
 * React is not security. Uses the same acting user as Procurement (PROCUREMENT_ACTING_USER_ID / _ROLE) until the shared
 * app login exists; when it does, only ActingUser::fromConfig() changes and this class stays as it is.
 *
 * Must run after Procurement's "procurement.acting-user" middleware, which binds ActingUser for the request.
 */
class OwnerOnly
{
    public function handle(Request $request, Closure $next): Response
    {
        $acting = app(ActingUser::class);

        if (! $acting->isConfigured()) {
            return response()->json(['message' => 'No acting user: '.$acting->problem()], 403);
        }
        if (! $acting->hasRole('admin')) {
            return response()->json(['message' => 'The Owner Console is for the owner (admin) only.'], 403);
        }

        return $next($request);
    }
}
