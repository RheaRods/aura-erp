<?php

namespace App\Modules\Forecast;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class ForecastServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Same pattern as the Trends module: routes.php is mounted under
        // /api/forecast with the "api" middleware group.
        // No migrations: demand_forecast already exists in the shared database.
        Route::prefix('api/forecast')
            ->middleware(['api', 'auth:sanctum', 'role:manager,admin'])
            ->name('forecast.')
            ->group(__DIR__.'/routes.php');
    }
}
