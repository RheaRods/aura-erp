<?php

use App\Modules\Procurement\Controllers\HealthController;
use App\Modules\Procurement\Controllers\SupplierController;
use Illuminate\Support\Facades\Route;

/*
| Procurement module routes.
| Loaded by ProcurementServiceProvider under /api/procurement with the "api"
| middleware group and procurement.acting-user (optional on reads).
| Write routes (P2+) add ->middleware('procurement.acting-user:required').
*/

Route::get('/health', HealthController::class)->name('health');

Route::get('/suppliers', [SupplierController::class, 'index'])->name('suppliers.index');
