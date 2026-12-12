<?php

namespace App\Modules\Sales;

use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class SalesServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // sales_order already exists in the shared database, so no migrations are loaded.
        Route::prefix('api/sales')->middleware(['api', 'auth:sanctum', 'role:manager,admin'])->name('sales.')->group(__DIR__.'/routes.php');
    }
}
