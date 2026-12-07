<?php

namespace App\Modules\Auth\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets a route say which roles may use it:
 *
 *     ->middleware(['auth:sanctum', 'role:manager'])
 *     ->middleware(['auth:sanctum', 'role:manager,admin'])
 *
 * Valid roles are the database enum user_role: admin | manager | staff.
 * Put it AFTER auth:sanctum — on its own it has nobody to check.
 */
class RequireRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();

        if ($user === null) {
            return response()->json(['message' => 'Sign in to continue.'], 401);
        }

        if ($roles !== [] && ! in_array($user->role, $roles, true)) {
            return response()->json(
                ['message' => 'Your account does not have permission for this.'],
                403
            );
        }

        return $next($request);
    }
}