<?php

use App\Modules\Owner\Controllers\ActivityController;
use App\Modules\Owner\Controllers\InventoryController;
use App\Modules\Owner\Controllers\SalesController;
use Illuminate\Support\Facades\Route;

// Loaded by OwnerServiceProvider under /api/owner. GET only: the Owner Console reads, it never writes here.

Route::prefix('sales')->name('sales.')->group(function () {
    Route::get('summary', [SalesController::class, 'summary'])->name('summary');
    Route::get('trend', [SalesController::class, 'trend'])->name('trend');
    Route::get('top-products', [SalesController::class, 'topProducts'])->name('top-products');
    Route::get('by-category', [SalesController::class, 'byCategory'])->name('by-category');
});

Route::get('inventory', [InventoryController::class, 'index'])->name('inventory.index');
Route::get('inventory/health', [InventoryController::class, 'health'])->name('inventory.health');

Route::get('activity', [ActivityController::class, 'index'])->name('activity.index');
