<?php

namespace App\Modules\Owner;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class OwnerServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/config.php', 'owner');
    }

    public function boot(): void
    {
        // Each person must be signed in (Sanctum token from /api/auth/login) and have the role "admin".
        // "role" is the alias registered by the Auth module (Modules/Auth). No access code, no shared acting user.
        // This module has no migrations and writes nothing: it only reads tables other modules own.
        Route::prefix('api/owner')
            ->middleware(['api', 'auth:sanctum', 'role:admin'])
            ->name('owner.')
            ->group(__DIR__.'/routes.php');
    }
}
