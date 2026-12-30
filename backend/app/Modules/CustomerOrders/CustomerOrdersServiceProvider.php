<?php

namespace App\Modules\CustomerOrders;

use App\Modules\CustomerOrders\Middleware\RequireCustomer;
use App\Modules\CustomerOrders\Middleware\RequireOrderTables;
use App\Modules\CustomerOrders\Models\Customer;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/**
 * B2C: the customer app's API (Akancha).
 *
 * Customers sign in with their own Sanctum guard, "customer", whose tokens
 * belong to Models\Customer. Staff routes use the "sanctum" guard, which only
 * accepts App\Modules\Auth\Models\AppUser tokens, so a customer token never
 * opens a staff page, and a staff token never opens a customer route.
 *
 * The guard is added here, not in config/auth.php, so no shared file changes.
 * Removing this module = deleting one line from bootstrap/providers.php.
 */
class CustomerOrdersServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/config.php', 'customer_orders');

        config([
            'auth.providers.customers' => ['driver' => 'eloquent', 'model' => Customer::class],
            'auth.guards.customer' => ['driver' => 'sanctum', 'provider' => 'customers'],
        ]);
    }

    public function boot(Router $router): void
    {
        $router->aliasMiddleware('customer', RequireCustomer::class);
        $router->aliasMiddleware('customer.orders-ready', RequireOrderTables::class);

        // Under /api/ like every other module: vercel.json sends /api/* to Laravel.
        Route::prefix('api/customer')
            ->middleware(['api'])
            ->name('customer.')
            ->group(__DIR__.'/routes.php');
    }
}
