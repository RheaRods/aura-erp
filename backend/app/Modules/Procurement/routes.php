<?php

use App\Modules\Procurement\Controllers\AiController;
use App\Modules\Procurement\Controllers\ApprovalController;
use App\Modules\Procurement\Controllers\AuditController;
use App\Modules\Procurement\Controllers\ForecastController;
use App\Modules\Procurement\Controllers\HealthController;
use App\Modules\Procurement\Controllers\NewItemController;
use App\Modules\Procurement\Controllers\PriceRequestController;
use App\Modules\Procurement\Controllers\ProductController;
use App\Modules\Procurement\Controllers\PurchaseOrderController;
use App\Modules\Procurement\Controllers\RequestController;
use App\Modules\Procurement\Controllers\ShortlistController;
use App\Modules\Procurement\Controllers\SupplierController;
use App\Modules\Procurement\Controllers\VendorResponseController;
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
Route::get('/suppliers/{supplier}', [SupplierController::class, 'show'])->whereNumber('supplier')->name('suppliers.show');

Route::get('/forecast-items', [ForecastController::class, 'index'])->name('forecast.index');
Route::get('/requests', [RequestController::class, 'index'])->name('requests.index');
Route::get('/requests/{procurementRequest}', [RequestController::class, 'show'])->whereUuid('procurementRequest')->name('requests.show');
Route::get('/requests/{procurementRequest}/timeline', [RequestController::class, 'timeline'])->whereUuid('procurementRequest')->name('requests.timeline');
Route::get('/requests/{procurementRequest}/candidates', [ShortlistController::class, 'candidates'])->whereUuid('procurementRequest')->name('shortlist.candidates');
Route::get('/requests/{procurementRequest}/prices', [PriceRequestController::class, 'index'])->whereUuid('procurementRequest')->name('prices.index');
Route::get('/requests/{procurementRequest}/item-master', [NewItemController::class, 'show'])->whereUuid('procurementRequest')->name('item-master.show');
Route::get('/purchase-orders', [PurchaseOrderController::class, 'index'])->name('purchase-orders.index');
Route::get('/purchase-orders/{purchaseOrder}', [PurchaseOrderController::class, 'show'])->whereUuid('purchaseOrder')->name('purchase-orders.show');
Route::get('/audit', [AuditController::class, 'index'])->name('audit.index');
Route::get('/approvals', [ApprovalController::class, 'index'])->name('approvals.index');

// ---- Write (acting user required) ----
Route::middleware('procurement.acting-user:required')->group(function () {
    Route::post('/requests', [RequestController::class, 'store'])->name('requests.store');
    Route::post('/suppliers', [SupplierController::class, 'store'])->name('suppliers.store'); // typed in by hand
    Route::patch('/suppliers/{supplier}', [SupplierController::class, 'update'])->whereNumber('supplier')->name('suppliers.update');
    Route::delete('/suppliers/{supplier}', [SupplierController::class, 'destroy'])->whereNumber('supplier')->name('suppliers.destroy'); // only if never used

    // Vendor ranking: manual top 3, single approval (approval creates the rank #1 draft PO)
    Route::whereUuid('procurementRequest')->group(function () {
        Route::put('/requests/{procurementRequest}/shortlist', [ShortlistController::class, 'save'])->name('shortlist.save');
        Route::post('/requests/{procurementRequest}/shortlist/approve', [ShortlistController::class, 'approve'])->name('shortlist.approve');
        Route::post('/requests/{procurementRequest}/shortlist/reject', [ShortlistController::class, 'reject'])->name('shortlist.reject');
        // Ask several suppliers for their price before ordering (emails each one a link)
        Route::post('/requests/{procurementRequest}/prices', [PriceRequestController::class, 'store'])->name('prices.store');
        // AI analysis of the candidates: reuses the saved one unless force=true
        Route::post('/requests/{procurementRequest}/ai-analysis', [AiController::class, 'analyse'])->name('ai.analyse');
        // New item received: add it to item_master (insert-only) or link the existing product
        Route::post('/requests/{procurementRequest}/item-master', [NewItemController::class, 'store'])->name('item-master.store');
    });

    // Purchase orders
    Route::whereUuid('purchaseOrder')->group(function () {
        Route::patch('/purchase-orders/{purchaseOrder}', [PurchaseOrderController::class, 'update'])->name('purchase-orders.update');
        Route::post('/purchase-orders/{purchaseOrder}/approve', [PurchaseOrderController::class, 'approve'])->name('purchase-orders.approve');
        Route::post('/purchase-orders/{purchaseOrder}/reject', [PurchaseOrderController::class, 'reject'])->name('purchase-orders.reject');
        Route::post('/purchase-orders/{purchaseOrder}/send', [PurchaseOrderController::class, 'send'])->name('purchase-orders.send');
        Route::post('/purchase-orders/{purchaseOrder}/email', [PurchaseOrderController::class, 'email'])->name('purchase-orders.email');
        Route::post('/purchase-orders/{purchaseOrder}/responses', [PurchaseOrderController::class, 'recordResponse'])->name('purchase-orders.responses');
        Route::post('/purchase-orders/{purchaseOrder}/ask-supplier', [PurchaseOrderController::class, 'askSupplier'])->name('purchase-orders.ask-supplier');
        Route::post('/purchase-orders/{purchaseOrder}/reopen', [PurchaseOrderController::class, 'reopen'])->name('purchase-orders.reopen');
        Route::post('/purchase-orders/{purchaseOrder}/cancel-rest', [PurchaseOrderController::class, 'cancelRest'])->name('purchase-orders.cancel-rest');
        Route::post('/purchase-orders/{purchaseOrder}/timeout', [PurchaseOrderController::class, 'timeout'])->name('purchase-orders.timeout');
        Route::post('/purchase-orders/{purchaseOrder}/delivery-status', [PurchaseOrderController::class, 'deliveryStatus'])->name('purchase-orders.delivery-status');
        Route::post('/purchase-orders/{purchaseOrder}/receipts', [PurchaseOrderController::class, 'receipt'])->name('purchase-orders.receipts');
        Route::post('/purchase-orders/{purchaseOrder}/ai-email-draft', [AiController::class, 'draftEmail'])->name('ai.email-draft');
        Route::post('/purchase-orders/{purchaseOrder}/ai-classify-reply', [AiController::class, 'classifyReply'])->name('ai.classify-reply');
    });

    Route::post('/responses/{vendorResponse}/decision', [VendorResponseController::class, 'decide'])->whereUuid('vendorResponse')->name('responses.decide');
});
