<?php

use App\Modules\CustomerOrders\Controllers\CatalogController;
use Illuminate\Support\Facades\Route;

// Every route here needs a signed-in customer (see Middleware/RequireCustomer).
// Sign-in itself (request-otp, verify-otp) comes in the next step, outside this group.
Route::middleware('customer')->group(function (): void {
    Route::get('categories', [CatalogController::class, 'categories'])->name('categories');
    Route::get('products', [CatalogController::class, 'products'])->name('products');
    Route::get('products/{productId}', [CatalogController::class, 'product'])
        ->whereNumber('productId')
        ->name('product');
});
