<?php

namespace App\Modules\Auth;

use App\Modules\Auth\Commands\SetPassword;
use App\Modules\Auth\Middleware\RequireRole;
use Illuminate\Support\ServiceProvider;

/**
 * Wires up logging in to AURA.
 *
 * Deliberately small: it adds routes under /api/auth, one middleware alias,
 * and one console command. It changes nothing that Procurement, OCR or
 * Inventory already do, so it can be removed by deleting one line from
 * bootstrap/providers.php.
 */
class AuthServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // 'role:manager' as a route filter, e.g. ->middleware(['auth:sanctum', 'role:manager'])
        $this->app['router']->aliasMiddleware('role', RequireRole::class);

        // Routes must sit under /api/ — vercel.json sends /api/* to the backend
        // and everything else to React. A login route outside /api/ would
        // return the HTML page instead of JSON.
        $this->loadRoutesFrom(__DIR__.'/routes.php');

        if ($this->app->runningInConsole()) {
            $this->commands([SetPassword::class]);
        }
    }
}