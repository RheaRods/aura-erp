<?php

namespace App\Modules\Trends;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class TrendsServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Same pattern as the Procurement module: routes.php is mounted under
        // /api/trends with the "api" middleware group.
        // No loadMigrationsFrom() on purpose: this module has no migrations.
        // The trend tables already exist in the shared Supabase database.
        Route::prefix('api/trends')
            ->middleware(['api', 'auth:sanctum', 'role:manager,admin'])
            ->name('trends.')
            ->group(__DIR__.'/routes.php');
    }
}