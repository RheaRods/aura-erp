<?php

namespace App\Modules\VendorDiscovery;

use App\Modules\Procurement\Middleware\RequireAccessCode;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class VendorDiscoveryServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Same guards as /api/procurement: the shared access code first (before any record is looked up),
        // then the acting-user alias registered by ProcurementServiceProvider.
        Route::prefix('api/vendor-discovery')
            ->middleware([RequireAccessCode::class, 'api', 'procurement.acting-user'])
            ->name('vendor-discovery.')
            ->group(__DIR__.'/routes.php');
    }
}
