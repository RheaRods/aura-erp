<?php

use App\Modules\Auth\Controllers\AuthController;
use Illuminate\Support\Facades\Route;

Route::prefix('api/auth')->group(function (): void {

    // Open, because you cannot be signed in before you sign in.
    // throttle:5,1 — five attempts a minute per IP, so a stolen email
    // address cannot be hammered with guessed passwords.
    Route::post('login', [AuthController::class, 'login'])
        ->middleware('throttle:5,1');

    // Everything past here needs a valid token.
    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('me', [AuthController::class, 'me']);
        Route::post('logout', [AuthController::class, 'logout']);
    });
});