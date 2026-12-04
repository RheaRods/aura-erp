<?php

use App\Modules\Sales\Controllers\SalesController;
use Illuminate\Support\Facades\Route;

// READ ONLY: historical sales from the sales_order table.
Route::get('/orders', [SalesController::class, 'orders'])->name('orders');
Route::get('/analytics', [SalesController::class, 'analytics'])->name('analytics');