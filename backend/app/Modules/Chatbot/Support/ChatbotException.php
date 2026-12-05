<?php

namespace App\Modules\Chatbot\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

/**
 * A chatbot problem the user can be told about. Rendered as JSON with a
 * machine-readable "code" and a safe message, never as an unexplained 500.
 * Only expected situations use this class; any other exception (a bug, a
 * database error inside a tool) is NOT converted and stays a normal 500.
 */
class ChatbotException extends RuntimeException
{
    public function __construct(
        string $message,
        private readonly int $status = 422,
        public readonly string $reason = 'chatbot_error',
        ?Throwable $previous = null,
    ) {
        parent::__construct($message, 0, $previous);
    }

    /** The agents service is not set up, down, or too slow. */
    public static function unavailable(string $why, ?Throwable $previous = null): self
    {
        return new self("The assistant is unavailable right now. {$why}", 503, 'ai_unavailable', $previous);
    }

    /** The agents service answered with something that does not fit the contract. */
    public static function unusable(?Throwable $previous = null): self
    {
        return new self('The assistant gave an answer I could not use. Please try again.', 502, 'ai_unusable', $previous);
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage(), 'code' => $this->reason], $this->status);
    }

    /**
     * Laravel calls this instead of its default reporting (any return value
     * other than false stops the default). Client mistakes (4xx) are expected:
     * one info line, no stack trace. Server-side problems (5xx: the AI service
     * is down or unusable) go to the log at error level with the full exception,
     * including the original cause when there is one.
     */
    public function report(): bool
    {
        $context = ['reason' => $this->reason, 'status' => $this->status];

        if ($this->status >= 500) {
            Log::error('chatbot.'.$this->reason.': '.$this->getMessage(), $context + ['exception' => $this]);
        } else {
            Log::info('chatbot.'.$this->reason, $context);
        }

        return true;
    }
}
