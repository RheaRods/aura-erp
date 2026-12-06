<?php

namespace App\Modules\Owner;

use App\Modules\Owner\Middleware\OwnerOnly;
use App\Modules\Procurement\Middleware\RequireAccessCode;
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
        // Same guards as Procurement (access code on an online backend, acting user), then "admin only".
        // This module has no migrations and writes nothing: it only reads tables other modules own.
        Route::prefix('api/owner')
            ->middleware([RequireAccessCode::class, 'api', 'procurement.acting-user', OwnerOnly::class])
            ->name('owner.')
            ->group(__DIR__.'/routes.php');
    }
}
