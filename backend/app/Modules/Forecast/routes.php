<?php

use App\Modules\Forecast\Controllers\ForecastController;
use Illuminate\Support\Facades\Route;

/*
| Demand Forecast routes. Loaded by ForecastServiceProvider under /api/forecast.
| No login check yet (login is a separate module), so keep this local.
|
| Nothing here places an order and nothing here changes a reorder level.
| Decisions on the reorder cards are kept in forecast_approvals and go nowhere else.
*/

Route::get('/ping', [ForecastController::class, 'ping'])->name('ping');

// The last result, instantly (cached). {"status":"none"} if nothing has been run yet.
Route::get('/latest', [ForecastController::class, 'latest'])->name('latest');

// Recompute everything from the shop's own sales and save the next week to demand_forecast.
Route::post('/run', [ForecastController::class, 'run'])->name('run');

// What people decided on the reorder cards (approve / edit quantity / remove).
// Approving records the decision only. Procurement lists approved ones under "From forecasting"; a person there creates the request.
Route::get('/approvals', [ForecastController::class, 'approvals'])->name('approvals.index');
Route::post('/approvals', [ForecastController::class, 'decide'])->name('approvals.decide');
