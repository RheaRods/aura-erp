<?php

namespace App\Modules\Chatbot\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** POST /api/chatbot/message. Role checks live in ChatbotService. */
class ChatMessageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        // Only the most recent turns are kept; the browser may send more.
        $history = $this->input('history');
        if (is_array($history)) {
            $this->merge(['history' => array_slice(array_values($history), -(int) config('chatbot.max_history_turns', 8))]);
        }
    }

    public function rules(): array
    {
        return [
            'message' => ['required', 'string', 'min:1', 'max:'.config('chatbot.max_message_chars', 1000)],
            'history' => ['nullable', 'array'],
            'history.*.role' => ['required', 'in:user,assistant'],
            'history.*.content' => ['required', 'string', 'max:'.config('chatbot.max_history_chars', 2000)],
        ];
    }
}
