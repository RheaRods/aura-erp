<?php

namespace App\Modules\Procurement\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Talks to the FastAPI agents service (/agents). Only Laravel calls it;
 * React never does. If it is down, procurement falls back to manual forms.
 */
class AgentsClient
{
    public function __construct(
        private readonly ?string $baseUrl = null,
        private readonly ?string $token = null,
        private readonly ?int $timeout = null,
    ) {}

    public static function fromConfig(): self
    {
        return new self(
            config('procurement.agents.url'),
            config('procurement.agents.token'),
            (int) config('procurement.agents.timeout_seconds', 3),
        );
    }

    /** True only if GET {AGENTS_URL}/health answers 2xx with status "ok". Never throws. */
    public function health(): bool
    {
        if (! $this->baseUrl) {
            return false;
        }

        try {
            $request = Http::acceptJson()->timeout($this->timeout ?: 3)->connectTimeout(2);
            if ($this->token) {
                $request = $request->withToken($this->token);
            }
            $response = $request->get(rtrim($this->baseUrl, '/').'/health');

            return $response->successful() && $response->json('status') === 'ok';
        } catch (Throwable $e) {
            Log::info('Agents health check failed', ['error' => $e->getMessage()]);

            return false;
        }
    }
}
