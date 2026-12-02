<?php

namespace App\Modules\Procurement\Services\Agents;

use App\Modules\Procurement\Support\AgentsUnavailable;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Talks to the FastAPI agents service (/agents). Only Laravel calls it; React
 * never does. Each call returns ['meta' => ..., 'result' => ...], checked by
 * AgentOutput, or throws AgentsUnavailable so the caller can go manual.
 */
class AgentsClient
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
            config('procurement.agents.url'),
            config('procurement.agents.token'),
            (int) config('procurement.agents.health_timeout_seconds', 3),
            (int) config('procurement.agents.call_timeout_seconds', 30),
        );
    }

    /** Never throws. ok = the service answers and has a model (or fake mode). */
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
            Log::info('Agents health check failed', ['error' => $e->getMessage()]);

            return $down;
        }
    }

    public function supplierPerformance(array $payload): array
    {
        return $this->call('/procurement/supplier-performance', $payload,
            fn (array $r) => AgentOutput::performance($r, array_column($payload['candidates'], 'supplier_id')));
    }

    public function vendorSelection(array $payload): array
    {
        return $this->call('/procurement/vendor-selection', $payload,
            fn (array $r) => AgentOutput::selection($r, array_column($payload['candidates'], 'supplier_id'), $payload['code_top3']));
    }

    public function draftPoEmail(array $payload): array
    {
        return $this->call('/procurement/email/draft-po', $payload, fn (array $r) => AgentOutput::emailDraft($r, $payload['po']['po_number']));
    }

    public function classifyReply(array $payload): array
    {
        return $this->call('/procurement/email/classify-reply', $payload, fn (array $r) => AgentOutput::classification($r, $payload['reply_text']));
    }

    private function call(string $path, array $payload, callable $check): array
    {
        if (! $this->baseUrl || ! $this->token) {
            throw new AgentsUnavailable('The AI service is not set up (AGENTS_URL and AGENTS_API_TOKEN in backend/.env).');
        }

        try {
            $response = $this->http($this->callTimeout)->post($path, $payload);
        } catch (Throwable $e) {
            Log::warning('Agents call failed', ['path' => $path, 'error' => $e->getMessage()]);
            throw new AgentsUnavailable('The AI service did not answer in time.');
        }

        if (! $response->successful()) {
            Log::warning('Agents call refused', ['path' => $path, 'status' => $response->status(), 'error' => $response->json('error'), 'fields' => $response->json('fields')]);
            throw new AgentsUnavailable(match (true) {
                $response->status() === 401 => 'The AI service refused the token (AGENTS_API_TOKEN differs).',
                $response->json('error') === 'invalid_output' => 'The AI gave an unusable answer.',
                default => 'The AI model is not reachable right now.',
            });
        }

        $body = $response->json();
        if (! is_array($body) || ! is_array($body['result'] ?? null)) {
            throw new AgentsUnavailable('The AI gave an unusable answer.');
        }

        return ['meta' => AgentOutput::meta($body['meta'] ?? null), 'result' => $check($body['result'])];
    }

    private function http(int $timeout): PendingRequest
    {
        return Http::baseUrl(rtrim((string) $this->baseUrl, '/'))->acceptJson()->asJson()->withToken((string) $this->token)->timeout($timeout)->connectTimeout(2);
    }
}
