<?php

use App\Modules\CustomerOrders\Controllers\CatalogController;
use App\Modules\CustomerOrders\Controllers\CustomerAuthController;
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
});
