<?php

namespace App\Modules\Procurement;

use App\Modules\Procurement\Middleware\ResolveActingUser;
use App\Modules\Procurement\Services\AgentsClient;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class ProcurementServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/config.php', 'procurement');

        // Default for non-HTTP contexts (jobs, console). On HTTP requests the
        // ResolveActingUser middleware binds the instance first.
        $this->app->scoped(ActingUser::class, fn () => ActingUser::fromConfig());
        $this->app->singleton(AgentsClient::class, fn () => AgentsClient::fromConfig());
    }

    public function boot(Router $router): void
    {
        $router->aliasMiddleware('procurement.acting-user', ResolveActingUser::class);

        Route::prefix('api/procurement')
            ->middleware(['api', 'procurement.acting-user'])
            ->name('procurement.')
            ->group(__DIR__.'/routes.php');

        // Module migrations are proposals for the shared Supabase DB. Never
        // run them against it; the DB owner applies schema changes.
        $this->loadMigrationsFrom(__DIR__.'/Database/migrations');
    }
}
