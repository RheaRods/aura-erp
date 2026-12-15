<?php

// Chatbot module config, merged as config('chatbot.*') by ChatbotServiceProvider.
// env() is only read here.

return [

    /*
    | Who may use the assistant: the role of the signed-in person (users.role: admin | manager | staff).
    | The route checks it, and so does ChatbotService. Read-only.
    */
    'allowed_roles' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('CHATBOT_ALLOWED_ROLES', 'manager,admin')),
    ))),

    // Input limits. The browser box already stops at 1000 characters (AssistantChat.jsx).
    'max_message_chars' => 1000,
    'max_history_turns' => 8,
    'max_history_chars' => 2000,
    // Messages per minute for each signed-in person (see ChatbotServiceProvider).
    'rate_limit_per_minute' => (int) env('CHATBOT_RATE_LIMIT_PER_MINUTE', 20),

    /*
    | Save each answered question in the existing ai_chat_logs table (user, question, answer, area).
    | Off by default: turn it on (CHATBOT_LOG_CHATS=true) only on the environment whose database should get the rows.
    */
    'log_chats' => (bool) env('CHATBOT_LOG_CHATS', false),

    // A tool result bigger than this is refused instead of being sent to the AI service.
    'max_tool_data_bytes' => 50000,

    /*
    | Read-only tools the assistant may use: class names implementing
    | Contracts\ChatTool. The AI can only ever pick from this list, and Laravel
    | validates its arguments against each tool's own rules before anything runs.
    */
    'tools' => [
        \App\Modules\Chatbot\Tools\GetSuppliers::class,
        \App\Modules\Chatbot\Tools\GetPurchaseOrders::class,
        \App\Modules\Chatbot\Tools\GetStock::class,
        \App\Modules\Chatbot\Tools\OpenPage::class,
    ],

    /*
    | Time budget for ONE chat turn (two model calls plus the lookup).
    |   per call  (agents.call_timeout_seconds)  >= agents LLM_TIMEOUT_SECONDS + 5,
    |             so the agents service gives up first, with a clear error.
    |   whole turn (total_budget_seconds)        >= 2 x per call + 10 (lookup, overhead).
    | Defaults fit LLM_TIMEOUT_SECONDS=25 (agents/.env.example): 30 per call, 70 per turn.
    | The Docker image uses LLM_TIMEOUT_SECONDS=55, which needs AGENTS_CALL_TIMEOUT=60
    | and CHATBOT_TOTAL_BUDGET_SECONDS=130.
    | A call is never started with less than min_call_seconds left, and never waits
    | past the deadline. The browser should wait at least the budget plus 5 seconds.
    */
    'total_budget_seconds' => (int) env('CHATBOT_TOTAL_BUDGET_SECONDS', 70),
    'min_call_seconds' => 5,

    // Same service and token as Procurement (agents/ .env AGENTS_API_TOKEN).
    'agents' => [
        'url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),
        'token' => env('AGENTS_API_TOKEN'),
        'health_timeout_seconds' => (int) env('AGENTS_HEALTH_TIMEOUT', 3),
        'call_timeout_seconds' => (int) env('AGENTS_CALL_TIMEOUT', 30),
    ],
];
