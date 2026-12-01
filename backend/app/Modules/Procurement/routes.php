<?php

use App\Modules\Procurement\Controllers\AuditController;
use App\Modules\Procurement\Controllers\HealthController;
use App\Modules\Procurement\Controllers\ProductController;
use App\Modules\Procurement\Controllers\RequestController;
use App\Modules\Procurement\Controllers\SupplierController;
use Illuminate\Support\Facades\Route;

/*
| Procurement module routes, under /api/procurement ("api" middleware +
| procurement.acting-user). Writes require a configured acting user.
| Route ids are uuids (whereUuid), except suppliers/products (integer).
*/

// ---- Read ----
Route::get('/health', HealthController::class)->name('health');
Route::get('/products', [ProductController::class, 'index'])->name('products.index');
Route::get('/suppliers', [SupplierController::class, 'index'])->name('suppliers.index');

Route::get('/requests', [RequestController::class, 'index'])->name('requests.index');
Route::get('/requests/{procurementRequest}', [RequestController::class, 'show'])->whereUuid('procurementRequest')->name('requests.show');
Route::get('/audit', [AuditController::class, 'index'])->name('audit.index');

// ---- Write (acting user required) ----
Route::middleware('procurement.acting-user:required')->group(function () {
    Route::post('/requests', [RequestController::class, 'store'])->name('requests.store');
});
