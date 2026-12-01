<?php

namespace App\Modules\Procurement;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class ProcurementServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Route::prefix('api/procurement')
            ->middleware('api')
            ->name('procurement.')
            ->group(__DIR__.'/routes.php');

        // Module migrations are proposals for the shared Supabase DB. Never
        // run them against it; the DB owner applies schema changes.
        $this->loadMigrationsFrom(__DIR__.'/Database/migrations');
    }
}
