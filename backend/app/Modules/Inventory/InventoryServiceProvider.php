<?php

namespace App\Modules\Inventory;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class InventoryServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Same pattern as the Procurement and Trends modules.
        // No loadMigrationsFrom(): the inventory tables already exist in the shared Supabase database.
        Route::prefix('api/inventory')
            ->middleware('api')
            ->name('inventory.')
            ->group(__DIR__.'/routes.php');
    }
}