<?php

namespace App\Modules\Chatbot\Services;

use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Procurement\Services\Agents\AgentOutput;
use App\Modules\Procurement\Support\AgentsUnavailable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Throwable;

/**
 * Talks to the FastAPI agents service (/agents), the same one Procurement uses.
 * Only Laravel calls it; React never does. The service does language only: it
 * has no database and receives only the data Laravel chooses to send.
 *
 * Contract (the Python side is built in Phase 2B). Every answer is
 * {"meta": {...}, "result": {...}}, checked here before use:
 *   POST /chatbot/plan     {message, history[], tools[]}        -> {tool: string|null, args: object, reply: string|null}
 *   POST /chatbot/compose  {message, history[], tool, data}     -> {reply: string}
 */
final class ChatbotAgentsClient
{
    public function __construct(
        private readonly ?string $baseUrl = null,
        private readonly ?string $token = null,
        private readonly int $healthTimeout = 3,
        private readonly int $callTimeout = 30,
    ) {}

    public static function fromConfig(): self
    {
        return new self(
            config('chatbot.agents.url'),
            config('chatbot.agents.token'),
            (int) config('chatbot.agents.health_timeout_seconds', 3),
            (int) config('chatbot.agents.call_timeout_seconds', 30),
        );
    }

    /** Never throws, on purpose: it is a health probe and must not break the status page. ok = the service answers and has a model (or fake mode). */
    public function status(): array
    {
        $down = ['ok' => false, 'fake' => false, 'model' => null];
        if (! $this->baseUrl || ! $this->token) {
            return $down;
        }

        try {
            $response = $this->http($this->healthTimeout)->get('/health');

            return $response->successful() && $response->json('status') === 'ok'
                ? ['ok' => true, 'fake' => (bool) $response->json('fake'), 'model' => (string) $response->json('model')]
                : $down;
        } catch (Throwable $e) {
            Log::info('Chatbot agents health check failed', ['error' => $e->getMessage()]);

            return $down;
        }
    }

    /** Which tool (if any) answers the question, with which arguments; or a direct reply. */
    public function plan(array $payload): array
    {
        $out = $this->call('/chatbot/plan', $payload, [
            'tool' => ['nullable', 'string', 'max:60', 'regex:/^[a-z][a-z0-9_]*$/'],
            'args' => ['nullable', 'array'],
            'reply' => ['nullable', 'string', 'max:2000', 'required_without:tool'],
        ]);
        $r = $out['result'];
        $tool = $r['tool'] ?? null;

        $out['result'] = [
            'tool' => $tool,
            'args' => $tool === null ? [] : ($r['args'] ?? []),
            'reply' => $tool === null ? $r['reply'] : null,
        ];

        return $out;
    }

    /** Words for an answer, from the data Laravel fetched. */
    public function compose(array $payload): array
    {
        return $this->call('/chatbot/compose', $payload, [
            'reply' => ['required', 'string', 'min:1', 'max:4000'],
        ]);
    }

    /** @return array{meta: array, result: array} */
    private function call(string $path, array $payload, array $rules): array
    {
        if (! $this->baseUrl || ! $this->token) {
            throw ChatbotException::unavailable('The AI service is not set up (AGENTS_URL and AGENTS_API_TOKEN in backend/.env).');
        }

        try {
            $response = $this->http($this->callTimeout)->post($path, $payload);
        } catch (ConnectionException $e) {
            // Only "could not connect / timed out" is mapped to 503. Any other exception is a bug and is left alone.
            Log::warning('Chatbot agents call failed', ['path' => $path]);
            throw ChatbotException::unavailable('The AI service did not answer in time.', $e);
        }

        if (! $response->successful()) {
            Log::warning('Chatbot agents call refused', ['path' => $path, 'status' => $response->status(), 'error' => $response->json('error')]);
            throw ChatbotException::unavailable($response->status() === 401
                ? 'The AI service refused the token (AGENTS_API_TOKEN differs).'
                : 'The AI model is not reachable right now.');
        }

        $body = $response->json();
        if (! is_array($body) || ! is_array($body['result'] ?? null)) {
            throw ChatbotException::unusable();
        }

        try {
            $meta = AgentOutput::meta($body['meta'] ?? null);
        } catch (AgentsUnavailable $e) {
            throw ChatbotException::unusable($e);
        }

        $validator = Validator::make($body['result'], $rules);
        if ($validator->fails()) {
            Log::warning('Chatbot agents answer rejected', ['path' => $path, 'fields' => array_keys($validator->errors()->toArray())]);
            throw ChatbotException::unusable();
        }

        // Only the fields named in $rules get through.
        return ['meta' => $meta, 'result' => $validator->validated()];
    }

    private function http(int $timeout): PendingRequest
    {
        return Http::baseUrl(rtrim((string) $this->baseUrl, '/'))->acceptJson()->asJson()->withToken((string) $this->token)->timeout($timeout)->connectTimeout(2);
    }
}
