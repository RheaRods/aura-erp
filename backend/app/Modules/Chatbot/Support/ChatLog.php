<?php

namespace App\Modules\Chatbot\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Saves one row per answered question in the existing `ai_chat_logs` table (who asked, what, the answer, which area).
 *
 * - Off unless CHATBOT_LOG_CHATS=true, so nothing is written to a shared database by accident.
 * - Best effort: if saving fails the person still gets their answer. The failure goes to the server log
 *   with the request id only, never the question or the answer.
 * - Only this one INSERT. No table is created or changed here (the table already exists).
 * - Nothing in the app reads these rows back. They are for audit, read in the database by the owner/admin.
 */
class ChatLog
{
    /** The area shown in `related_module`, from the tool that answered. */
    private const AREAS = [
        'get_suppliers' => 'suppliers',
        'get_purchase_orders' => 'purchase_orders',
        'get_stock' => 'stock',
        'open_page' => 'navigation',
    ];

    /**
     * @param  array{reply: string, tools_used: list<string>, request_id: string}  $result  what ChatbotService returned
     */
    public function record(mixed $userId, string $question, array $result): void
    {
        if (! config('chatbot.log_chats', false)) {
            return;
        }

        $userId = (int) $userId;
        if ($userId <= 0) {
            return; // the table needs a real users.user_id
        }

        try {
            DB::table('ai_chat_logs')->insert([
                'user_id' => $userId,
                'query_text' => $question,
                'response_text' => $result['reply'],
                'related_module' => self::area($result['tools_used'] ?? []),
            ]);
        } catch (Throwable $e) {
            Log::warning('chatbot.log_failed', ['request_id' => $result['request_id'] ?? null, 'error' => class_basename($e)]);
        }
    }

    /** @param  list<string>  $tools */
    public static function area(array $tools): string
    {
        $first = $tools[0] ?? null;

        return $first === null ? 'general' : (self::AREAS[$first] ?? $first);
    }
}
