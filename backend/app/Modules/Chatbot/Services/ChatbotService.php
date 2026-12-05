<?php

namespace App\Modules\Chatbot\Services;

use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * One chat turn, read-only:
 *   1. check the acting user's role
 *   2. ask the AI service which registered tool answers the question
 *   3. run that tool here in Laravel (validated arguments, no SQL from the AI)
 *   4. ask the AI service to put the real data into words
 * Nothing here writes to the database.
 */
class ChatbotService
{
    public function __construct(
        private readonly ChatbotAgentsClient $agents,
        private readonly ToolRegistry $tools,
        private readonly ActingUser $user,
    ) {}

    /**
     * @param  list<array{role: string, content: string}>  $history
     * @return array{reply: string, tools_used: list<string>, request_id: string, actions: list<array>}
     */
    public function handle(string $message, array $history): array
    {
        $this->requireAllowedRole();

        $requestId = substr(str_replace('-', '', (string) Str::uuid()), 0, 8);
        $history = array_values($history);

        $plan = $this->agents->plan(['message' => $message, 'history' => $history, 'tools' => $this->tools->describe()])['result'];

        $used = [];
        if ($plan['tool'] === null) {
            $reply = $plan['reply'];
        } else {
            $data = $this->tools->execute($plan['tool'], $plan['args']);
            $this->requireSmallEnough($data);
            $used[] = $plan['tool'];

            $reply = $this->agents->compose([
                'message' => $message, 'history' => $history, 'tool' => $plan['tool'], 'data' => $data,
            ])['result']['reply'];
        }

        // Metadata only: never the question text or the data.
        Log::info('chatbot.message', ['request_id' => $requestId, 'role' => $this->user->role(), 'tools' => $used]);

        // "actions" is reserved for confirm-first actions in a later phase; always empty in v1.
        return ['reply' => $reply, 'tools_used' => $used, 'request_id' => $requestId, 'actions' => []];
    }

    private function requireAllowedRole(): void
    {
        if (! $this->user->hasRole(...(array) config('chatbot.allowed_roles', []))) {
            throw new ChatbotException('The assistant is available to managers and admins.', 403, 'role_not_allowed');
        }
    }

    private function requireSmallEnough(array $data): void
    {
        if (strlen((string) json_encode($data)) > (int) config('chatbot.max_tool_data_bytes', 50000)) {
            throw new ChatbotException('That needs too much data to answer in one go. Please ask something narrower.', 422, 'too_much_data');
        }
    }
}
