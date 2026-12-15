<?php

namespace App\Modules\Chatbot\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Chatbot\Requests\ChatMessageRequest;
use App\Modules\Chatbot\Services\ChatbotAgentsClient;
use App\Modules\Chatbot\Services\ChatbotService;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChatController extends Controller
{
    /** GET /api/chatbot/status: can the assistant answer right now, and may this user use it? No secrets, no ids. */
    public function status(Request $request, ChatbotAgentsClient $agents, ToolRegistry $tools): JsonResponse
    {
        $ai = $agents->status();
        $role = (string) $request->user()->role;

        return response()->json([
            'available' => $ai['ok'],
            'fake' => $ai['fake'],
            'model' => $ai['model'],
            'role' => $role,
            'allowed' => in_array($role, (array) config('chatbot.allowed_roles', []), true),
            'tools' => array_column($tools->describe($role), 'name'),
            // How long one message may take at most; the browser should wait this long plus a few seconds.
            'timeout_seconds' => (int) config('chatbot.total_budget_seconds', 70),
        ]);
    }

    /** POST /api/chatbot/message: one read-only chat turn. */
    public function message(ChatMessageRequest $request, ChatbotService $service, ChatLog $log): JsonResponse
    {
        $v = $request->validated();
        $user = $request->user();

        $result = $service->handle($v['message'], $v['history'] ?? [], (string) $user->role);
        // Only answered questions are saved (a refusal or an error throws before this line). Never stops the reply.
        $log->record($user->getAuthIdentifier(), $v['message'], $result);

        return response()->json($result);
    }
}
