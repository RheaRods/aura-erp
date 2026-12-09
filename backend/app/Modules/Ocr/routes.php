<?php

use App\Modules\Ocr\Controllers\DeliveryCaseController;
use App\Modules\Ocr\Controllers\ToleranceController;
use App\Modules\Ocr\Controllers\InvoiceController;
use App\Modules\Ocr\Controllers\LookupController;
use App\Modules\Ocr\Controllers\ScanController;
use Illuminate\Support\Facades\Route;

// Loaded by OcrServiceProvider under the prefix /api/ocr

// lists for the screens (read-only)
Route::get('suppliers', [LookupController::class, 'suppliers'])->name('suppliers');
Route::get('suppliers/{supplier}/purchase-orders', [LookupController::class, 'purchaseOrders'])->whereNumber('supplier')->name('purchase-orders');
Route::get('purchase-orders/{po}/lines', [LookupController::class, 'poLines'])->whereUuid('po')->name('po-lines');

Route::get('delivery-summary', [LookupController::class, 'deliverySummary'])->name('delivery-summary');

// step 1: read the bill
Route::post('scan', [ScanController::class, 'parse'])->name('scan');

// steps 2-3 and the saved invoices
Route::get('invoices/lookup', [InvoiceController::class, 'lookup'])->name('invoices.lookup');
Route::get('invoices', [InvoiceController::class, 'index'])->name('invoices.index');
Route::post('invoices', [InvoiceController::class, 'store'])->name('invoices.store');
Route::put('invoices/{invoice}', [InvoiceController::class, 'update'])->whereNumber('invoice')->name('invoices.update');
Route::post('invoices/{invoice}/recheck', [InvoiceController::class, 'recheck'])->whereNumber('invoice')->name('invoices.recheck');
Route::post('invoices/{invoice}/reject', [InvoiceController::class, 'reject'])->whereNumber('invoice')->name('invoices.reject');
Route::post('invoices/{invoice}/reopen', [InvoiceController::class, 'reopen'])->whereNumber('invoice')->name('invoices.reopen');
Route::post('invoices/{invoice}/send-for-approval', [InvoiceController::class, 'sendForApproval'])->whereNumber('invoice')->name('invoices.send-for-approval');
Route::post('invoices/{invoice}/approve', [InvoiceController::class, 'approve'])->whereNumber('invoice')->name('invoices.approve');
Route::post('invoices/{invoice}/pay', [InvoiceController::class, 'pay'])->whereNumber('invoice')->name('invoices.pay');
Route::delete('invoices/{invoice}', [InvoiceController::class, 'destroy'])->whereNumber('invoice')->name('invoices.destroy');

// ---------------------------------------------------------------- delivery exceptions
// Damaged goods and short deliveries. Everything here is for the MANAGER and the OWNER; a supplier never
// opens any of it, because the supplier is only ever emailed.

// why one bill is on hold, line by line (the matching screen)
Route::get('invoices/{invoice}/exceptions', [DeliveryCaseController::class, 'invoiceExceptions'])->whereNumber('invoice')->name('invoices.exceptions');

Route::get('delivery-cases', [DeliveryCaseController::class, 'index'])->name('cases.index');
Route::get('delivery-cases/candidates', [DeliveryCaseController::class, 'candidates'])->name('cases.candidates');
Route::get('delivery-cases/for-owner', [DeliveryCaseController::class, 'forOwner'])->name('cases.for-owner');
Route::get('blocked-stock', [DeliveryCaseController::class, 'blockedStock'])->name('blocked-stock');
Route::post('delivery-cases', [DeliveryCaseController::class, 'store'])->name('cases.store');
// Reads the mailbox on demand. The scheduled command does the same job unattended.
Route::post('delivery-cases/check-replies', [DeliveryCaseController::class, 'checkReplies'])->name('cases.check-replies');

Route::prefix('delivery-cases/{case}')->whereNumber('case')->name('cases.')->group(function () {
    Route::get('/', [DeliveryCaseController::class, 'show'])->name('show');
    Route::get('draft-email', [DeliveryCaseController::class, 'draftEmail'])->name('draft-email');
    Route::post('send-email', [DeliveryCaseController::class, 'sendEmail'])->name('send-email');
    Route::post('response', [DeliveryCaseController::class, 'recordResponse'])->name('response');
    Route::post('replies/{reply}/ignore', [DeliveryCaseController::class, 'ignoreReply'])->whereNumber('reply')->name('replies.ignore');
    Route::post('commitments', [DeliveryCaseController::class, 'addCommitment'])->name('commitments');
    Route::post('commitments/{commitment}/accept', [DeliveryCaseController::class, 'acceptCommitment'])->whereNumber('commitment')->name('commitments.accept');
    Route::post('commitments/{commitment}/cancel', [DeliveryCaseController::class, 'cancelCommitment'])->whereNumber('commitment')->name('commitments.cancel');
    Route::post('commitments/{commitment}/fulfil', [DeliveryCaseController::class, 'fulfilCommitment'])->whereNumber('commitment')->name('commitments.fulfil');
    Route::post('blocked/{blocked}/clear', [DeliveryCaseController::class, 'clearBlocked'])->whereNumber('blocked')->name('blocked.clear');
    Route::post('escalate', [DeliveryCaseController::class, 'escalate'])->name('escalate');
    Route::post('decide', [DeliveryCaseController::class, 'decide'])->name('decide');
    Route::post('settle', [DeliveryCaseController::class, 'settle'])->name('settle');
    Route::post('close', [DeliveryCaseController::class, 'close'])->name('close');
    Route::post('correct', [DeliveryCaseController::class, 'correct'])->name('correct');
});

// the allowed small shortage, set by the owner
Route::get('tolerances', [ToleranceController::class, 'index'])->name('tolerances.index');
Route::post('tolerances', [ToleranceController::class, 'store'])->name('tolerances.store');
Route::delete('tolerances/{tolerance}', [ToleranceController::class, 'destroy'])->whereNumber('tolerance')->name('tolerances.destroy');