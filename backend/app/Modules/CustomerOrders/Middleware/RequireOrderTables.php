<?php

namespace App\Modules\CustomerOrders\Middleware;

use App\Modules\CustomerOrders\Services\OrderTables;
use App\Modules\CustomerOrders\Support\ApiError;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Before B2C1 is run, every order call answers 503 orders_not_set_up and writes nothing.
 * The app then shows "Ordering opens soon". Sign-in, products and categories still work.
 */
class RequireOrderTables
{
    public function __construct(private readonly OrderTables $tables) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! $this->tables->ready()) {
            return ApiError::make(503, 'orders_not_set_up', 'Ordering opens soon.');
        }

        return $next($request);
    }
}
