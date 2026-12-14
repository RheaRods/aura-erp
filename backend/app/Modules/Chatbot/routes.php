<?php

use App\Modules\Chatbot\Controllers\ChatController;
use Illuminate\Support\Facades\Route;

/*
| Chatbot module routes, under /api/chatbot. The person must be signed in
| (auth:sanctum) with an allowed role (see ChatbotServiceProvider). Read-only:
| no route here changes any ERP data.
*/

Route::get('/status', [ChatController::class, 'status'])->name('status');

Route::post('/message', [ChatController::class, 'message'])
    ->middleware('throttle:chatbot')
    ->name('message');
