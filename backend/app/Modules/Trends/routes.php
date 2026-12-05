<?php

use App\Modules\Trends\Controllers\BlockedController;
use App\Modules\Trends\Controllers\DraftOrderController;
use App\Modules\Trends\Controllers\EventsController;
use App\Modules\Trends\Controllers\IdeaDecisionController;
use App\Modules\Trends\Controllers\StagedRunController;
use App\Modules\Trends\Controllers\TrendDecisionController;
use App\Modules\Trends\Controllers\TrendRunController;
use App\Modules\Trends\Controllers\TrendsStatusController;
use Illuminate\Support\Facades\Route;

/*
| Trends module routes. Loaded by TrendsServiceProvider under /api/trends.
| No login check yet (login is a separate module), so keep this local and
| do not expose the backend publicly.
*/

Route::get('/ping', [TrendsStatusController::class, 'ping'])->name('ping');

Route::post('/run', [TrendRunController::class, 'run'])->name('run');
Route::get('/runs', [TrendRunController::class, 'index'])->name('runs.index');
Route::get('/runs/{id}', [TrendRunController::class, 'show'])->whereNumber('id')->name('runs.show');

// Decisions on reorder suggestions. A decision never orders anything.
Route::post('/recommendations/{id}/approve', [TrendDecisionController::class, 'approve'])->whereNumber('id')->name('recommendations.approve');
Route::post('/recommendations/{id}/reject', [TrendDecisionController::class, 'reject'])->whereNumber('id')->name('recommendations.reject');
Route::post('/recommendations/{id}/ignore', [TrendDecisionController::class, 'ignore'])->whereNumber('id')->name('recommendations.ignore');
Route::patch('/recommendations/{id}', [TrendDecisionController::class, 'edit'])->whereNumber('id')->name('recommendations.edit');

// Approved queue for Procurement.
Route::get('/approved', [TrendDecisionController::class, 'approved'])->name('approved');
Route::get('/approved/export', [TrendDecisionController::class, 'export'])->name('approved.export');

// Decisions on NEW-PRODUCT ideas (inventory_opportunities). Needs schema_proposal_001 applied.
// Approving an idea only records that a person agreed. It never creates an item or an order.
Route::post('/ideas/{id}/approve', [IdeaDecisionController::class, 'approve'])->whereNumber('id')->name('ideas.approve');
Route::post('/ideas/{id}/reject', [IdeaDecisionController::class, 'reject'])->whereNumber('id')->name('ideas.reject');
Route::post('/ideas/{id}/ignore', [IdeaDecisionController::class, 'ignore'])->whereNumber('id')->name('ideas.ignore');
Route::patch('/ideas/{id}', [IdeaDecisionController::class, 'edit'])->whereNumber('id')->name('ideas.edit');

// Events calendar (read by the analyzer on every scan).
Route::get('/events', [EventsController::class, 'index'])->name('events.index');
Route::post('/events', [EventsController::class, 'store'])->name('events.store');
Route::put('/events', [EventsController::class, 'update'])->name('events.update');
Route::delete('/events', [EventsController::class, 'destroy'])->name('events.destroy');

// Hand-off to Procurement: approved items -> one draft order -> export (JSON hands it off, CSV is for reading).
Route::get('/handoff', [DraftOrderController::class, 'overview'])->name('handoff');
Route::post('/draft/items', [DraftOrderController::class, 'addItems'])->name('draft.items.add');
Route::patch('/draft/items', [DraftOrderController::class, 'setQuantity'])->name('draft.items.quantity');
Route::post('/draft/items/remove', [DraftOrderController::class, 'removeItem'])->name('draft.items.remove');
Route::delete('/draft', [DraftOrderController::class, 'cancel'])->name('draft.cancel');
Route::get('/draft/export', [DraftOrderController::class, 'export'])->name('draft.export');

// "Run trend engine", one step at a time, so the page can show the agent working.
Route::post('/run/start', [StagedRunController::class, 'start'])->name('run.start');
Route::post('/run/{id}/extract', [StagedRunController::class, 'extract'])->whereNumber('id')->name('run.extract');
Route::post('/run/{id}/analyze', [StagedRunController::class, 'analyze'])->whereNumber('id')->name('run.analyze');

// Products the manager never wants suggested again.
Route::get('/blocked', [BlockedController::class, 'index'])->name('blocked.index');
Route::post('/blocked', [BlockedController::class, 'store'])->name('blocked.store');
Route::delete('/blocked', [BlockedController::class, 'destroy'])->name('blocked.destroy');
