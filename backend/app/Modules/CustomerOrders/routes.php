<?php

use App\Modules\CustomerOrders\Controllers\CatalogController;
use App\Modules\CustomerOrders\Controllers\CustomerAuthController;
use App\Modules\CustomerOrders\Controllers\OrderController;
use Illuminate\Support\Facades\Route;

// Open: you cannot be signed in before you sign in. Each phone number gets
// 5 tries a minute on each step (counted in CustomerAuthController).
Route::post('auth/request-otp', [CustomerAuthController::class, 'requestOtp'])->name('auth.request-otp');
Route::post('auth/verify-otp', [CustomerAuthController::class, 'verifyOtp'])->name('auth.verify-otp');

// Everything else needs a signed-in customer (see Middleware/RequireCustomer).
Route::middleware('customer')->group(function (): void {
    Route::post('auth/logout', [CustomerAuthController::class, 'logout'])->name('auth.logout');
    Route::get('me', [CustomerAuthController::class, 'me'])->name('me');
    Route::patch('me', [CustomerAuthController::class, 'updateMe'])->name('me.update');

    Route::get('categories', [CatalogController::class, 'categories'])->name('categories');
    Route::get('products', [CatalogController::class, 'products'])->name('products');
    Route::get('products/{productId}', [CatalogController::class, 'product'])
        ->whereNumber('productId')
        ->name('product');

    // Orders need the B2C1 tables. Until the DB owner runs B2C1 these answer 503 orders_not_set_up.
    Route::middleware('customer.orders-ready')->group(function (): void {
        Route::post('orders', [OrderController::class, 'store'])->name('orders.store');
        Route::get('orders', [OrderController::class, 'index'])->name('orders.index');
        Route::get('orders/{orderId}', [OrderController::class, 'show'])->whereNumber('orderId')->name('orders.show');
        Route::post('orders/{orderId}/cancel', [OrderController::class, 'cancel'])->whereNumber('orderId')->name('orders.cancel');
    });
});
