<?php

return [
    // Where the FastAPI agents service runs (agents/main.py). Same service and
    // token as the Trend Analyzer; the forecast needs no language model.
    'agents_url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),
    'agents_token' => env('AGENTS_API_TOKEN', ''),

    // The forecast is plain statistics and takes seconds, not minutes.
    'agents_timeout_seconds' => 90,

    // How many days of sales and stock movements are sent to the engine.
    'history_days' => 180,

    // Days from placing an order to stock on the shelf. Used for the suggested quantities.
    // item_master has no lead-time column, so this is one shop-wide figure.
    'lead_days' => 3,

    'lock_seconds' => 300,

    // How long the last result stays available for the page to open instantly.
    'cache_days' => 7,
];
