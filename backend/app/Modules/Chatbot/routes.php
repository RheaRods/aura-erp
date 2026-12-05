<?php

use App\Modules\Chatbot\Controllers\ChatController;
use Illuminate\Support\Facades\Route;

/*
| Chatbot module routes, under /api/chatbot ("api" middleware + the same access
| code and acting-user checks as Procurement). Read-only in v1: no route here
| changes any ERP data.
*/

Route::get('/status', [ChatController::class, 'status'])->name('status');

Route::post('/message', [ChatController::class, 'message'])
    ->middleware(['procurement.acting-user:required', 'throttle:chatbot'])
    ->name('message');
