<?php

// Chatbot module config, merged as config('chatbot.*') by ChatbotServiceProvider.
// env() is only read here.

return [

    /*
    | Who may use the assistant (ActingUser roles, see Procurement\Support\ActingUser).
    | Read-only in v1. Reuses the same acting user the Procurement module uses until
    | the shared app login lands.
    */
    'allowed_roles' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('CHATBOT_ALLOWED_ROLES', 'manager,admin')),
    ))),

    // Input limits. The browser box already stops at 1000 characters (AssistantChat.jsx).
    'max_message_chars' => 1000,
    'max_history_turns' => 8,
    'max_history_chars' => 2000,
    // Messages per minute for the whole backend (shared acting user, see ChatbotServiceProvider).
    'rate_limit_per_minute' => (int) env('CHATBOT_RATE_LIMIT_PER_MINUTE', 20),

    // A tool result bigger than this is refused instead of being sent to the AI service.
    'max_tool_data_bytes' => 50000,

    /*
    | Read-only tools the assistant may use: class names implementing
    | Contracts\ChatTool. Empty in Phase 2A; the data tools arrive in Phase 2B.
    | The AI can only ever pick from this list, and Laravel validates its arguments.
    */
    'tools' => [],

    // Same service and token as Procurement (agents/ .env AGENTS_API_TOKEN).
    'agents' => [
        'url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),
        'token' => env('AGENTS_API_TOKEN'),
        'health_timeout_seconds' => (int) env('AGENTS_HEALTH_TIMEOUT', 3),
        'call_timeout_seconds' => (int) env('AGENTS_CALL_TIMEOUT', 30),
    ],
];
