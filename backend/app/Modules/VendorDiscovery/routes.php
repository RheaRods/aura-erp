<?php

use App\Modules\VendorDiscovery\Controllers\DiscoveryController;
use Illuminate\Support\Facades\Route;

/*
| Vendor discovery routes, under /api/vendor-discovery.
| Web-found vendors wait in vendor_discovery_candidates until a manager or
| admin approves them; only then do they become suppliers.
*/

Route::get('/requests/{procurementRequest}/candidates', [DiscoveryController::class, 'candidates'])
    ->whereUuid('procurementRequest')->name('candidates.index');

Route::middleware('procurement.acting-user:required')->group(function () {
    Route::post('/requests/{procurementRequest}/search', [DiscoveryController::class, 'search'])
        ->whereUuid('procurementRequest')->name('search');

    // Route names must end in ".approve" / ".reject": DecisionRequest requires a comment on ".reject".
    Route::post('/candidates/{candidate}/approve', [DiscoveryController::class, 'approve'])
        ->whereUuid('candidate')->name('candidates.approve');
    Route::post('/candidates/{candidate}/reject', [DiscoveryController::class, 'reject'])
        ->whereUuid('candidate')->name('candidates.reject');
});
