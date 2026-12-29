<?php

namespace App\Modules\CustomerOrders\Middleware;

use App\Modules\CustomerOrders\Support\ApiError;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets in only a customer token. A staff token, an expired token or none at
 * all gets 401 in the contract's error shape, and the app goes back to the
 * phone screen.
 */
class RequireCustomer
{
    public function handle(Request $request, Closure $next): Response
    {
        $customer = Auth::guard('customer')->user();

        if ($customer === null) {
            return ApiError::make(401, 'signed_out', 'Please sign in again.');
        }

        Auth::shouldUse('customer'); // $request->user() is now the customer

        return $next($request);
    }
}
