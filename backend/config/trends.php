<?php

return [
    // Where the FastAPI agents service runs (agents/main.py). Set AGENTS_URL in .env to change it.
    'agents_url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),


        'agents_url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),

    // Shared secret. Same value as AGENTS_API_TOKEN in agents/.env.
    'agents_token' => env('AGENTS_API_TOKEN', ''),
    // A run still marked "running" after this many minutes is treated as dead.
    'stale_run_minutes' => 10,

    // How long the "one run at a time" lock is held at most.
    'lock_seconds' => 600,

    // How long Laravel waits for the agents service to answer.
    'agents_timeout_seconds' => 120,
];