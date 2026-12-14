<?php

namespace App\Modules\Chatbot\Services;

use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Chatbot\Support\PageCatalog;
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

        $budget = max(0, (int) config('chatbot.total_budget_seconds', 70));
        $deadline = microtime(true) + $budget;
        // A web server's own time limit (Windows counts waiting time) must not cut a valid turn short.
        // Not under the CLI: there it would put a limit on the whole process, e.g. a test run.
        if (PHP_SAPI !== 'cli' && function_exists('set_time_limit')) {
            @set_time_limit($budget + 15);
        }

        $plan = $this->agents->plan(
            ['message' => $message, 'history' => $history, 'tools' => $this->tools->describe($this->user->role())],
            $this->secondsLeft($deadline),
        )['result'];

        $used = [];
        $actions = [];
        if ($plan['tool'] === null) {
            $reply = $plan['reply'];
        } else {
            $done = $this->tools->executeWithActions($plan['tool'], $plan['args'], $this->user->role());
            $data = $done['data'];
            $actions = PageCatalog::buttons($done['actions']);
            $this->requireSmallEnough($data);
            $used[] = $plan['tool'];

            $reply = $this->agents->compose([
                'message' => $message, 'history' => $history, 'tool' => $plan['tool'], 'data' => $data,
            ], $this->secondsLeft($deadline))['result']['reply'];
        }

        // Metadata only: never the question text or the data.
        Log::info('chatbot.message', ['request_id' => $requestId, 'role' => $this->user->role(), 'tools' => $used]);

        // "actions" are buttons that open a page. They come from the tool that ran (PageCatalog keys), never from the AI's words,
        // and nothing happens until the manager presses one. Actions that change data are a later, confirm-first phase.
        return ['reply' => $reply, 'tools_used' => $used, 'request_id' => $requestId, 'actions' => $actions];
    }

    private function requireAllowedRole(): void
    {
        if (! $this->user->hasRole(...(array) config('chatbot.allowed_roles', []))) {
            throw new ChatbotException('The assistant is available to managers and admins.', 403, 'role_not_allowed');
        }
    }

    /** Whole seconds left in this turn. Refuses to start a model call that could not finish in time. */
    private function secondsLeft(float $deadline): int
    {
        $left = (int) floor($deadline - microtime(true));
        if ($left < (int) config('chatbot.min_call_seconds', 5)) {
            throw ChatbotException::unavailable('This is taking longer than the allowed time. Please try again.');
        }

        return $left;
    }

    private function requireSmallEnough(array $data): void
    {
        if (strlen((string) json_encode($data)) > (int) config('chatbot.max_tool_data_bytes', 50000)) {
            throw new ChatbotException('That needs too much data to answer in one go. Please ask something narrower.', 422, 'too_much_data');
        }
    }
}
