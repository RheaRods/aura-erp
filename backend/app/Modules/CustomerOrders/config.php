<?php

return [
    // 20 products a page, as the contract says.
    'per_page' => 20,

    // "Only 3 left" is shown at this many free or fewer. More than this is "in stock".
    'low_stock_at' => 5,

    // No SMS is sent while we are testing. Sign-in accepts this 6-digit test code instead.
    // Set B2C_TEST_OTP only in your own backend/.env, never in the repo, a doc or a chat;
    // the code is told in person. Empty = sign-in is off. Always off when APP_ENV=production.
    'test_otp' => env('B2C_TEST_OTP'),

    // A customer stays signed in this long (the contract says 30 days).
    'token_days' => 30,

    // Sign-in tries per phone number per minute (request-otp and verify-otp counted apart).
    'otp_tries_per_minute' => 5,
];
