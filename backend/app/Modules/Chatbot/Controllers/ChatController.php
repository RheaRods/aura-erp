<?php

namespace App\Modules\Chatbot\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Chatbot\Requests\ChatMessageRequest;
use App\Modules\Chatbot\Services\ChatbotAgentsClient;
use App\Modules\Chatbot\Services\ChatbotService;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Http\JsonResponse;

class ChatController extends Controller
{
    /** GET /api/chatbot/status: can the assistant answer right now, and may this user use it? No secrets, no ids. */
    public function status(ChatbotAgentsClient $agents, ToolRegistry $tools, ActingUser $user): JsonResponse
    {
        $ai = $agents->status();

        return response()->json([
            'available' => $ai['ok'],
            'fake' => $ai['fake'],
            'model' => $ai['model'],
            'role' => $user->isConfigured() ? $user->role() : null,
            'allowed' => $user->hasRole(...(array) config('chatbot.allowed_roles', [])),
            'tools' => $tools->names(),
            // How long one message may take at most; the browser should wait this long plus a few seconds.
            'timeout_seconds' => (int) config('chatbot.total_budget_seconds', 70),
        ]);
    }

    /** POST /api/chatbot/message: one read-only chat turn. */
    public function message(ChatMessageRequest $request, ChatbotService $service): JsonResponse
    {
        $v = $request->validated();

        return response()->json($service->handle($v['message'], $v['history'] ?? []));
    }
}
