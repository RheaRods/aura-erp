<?php

use App\Modules\Inventory\Controllers\InventoryController;
use Illuminate\Support\Facades\Route;

/*
| Inventory module routes. Loaded by InventoryServiceProvider under /api/inventory.
| Reads the catalogue; POST /items adds a product. No login check yet (login is a separate module), so keep this
| local and do not expose the backend publicly.
*/

Route::get('/items', [InventoryController::class, 'items'])->name('items');
Route::post('/items', [InventoryController::class, 'store'])->name('items.store');
