<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Things the manager never wants suggested again: a single product, or a whole
 * category so every brand of it is dropped at once.
 *
 * The list lives with the agents service, because the engine reads it while it
 * judges. Laravel checks the request and passes it on. The manager's decision
 * row stays in the database either way, so there is still a record of what the
 * AI suggested and what was decided.
 */
class BlockedController extends Controller
{
    public function index(): JsonResponse
    {
        return $this->forward('get', null);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->forward('post', $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:60'],
            'kind' => ['sometimes', 'in:product,category'],
            'reason' => ['sometimes', 'nullable', 'string', 'max:300'],
            'by' => ['sometimes', 'nullable', 'string', 'max:100'],
        ]));
    }

    public function destroy(Request $request): JsonResponse
    {
        $q = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'kind' => ['sometimes', 'in:product,category'],
        ]);

        return $this->forward('delete', null, $q);
    }

    private function forward(string $method, ?array $body, array $query = []): JsonResponse
    {
        $url = rtrim((string) config('trends.agents_url'), '/').'/trends/blocked';
        try {
            $client = Http::acceptJson()
                ->withToken((string) config('trends.agents_token'))
                ->timeout(15);
            $res = match ($method) {
                'get' => $client->get($url),
                'post' => $client->post($url, $body),
                'delete' => $client->delete($url, $query),
            };
        } catch (Throwable) {
            return response()->json(['message' => 'The AI service is not reachable. Is uvicorn running?'], 502);
        }

        if ($res->failed()) {
            $detail = $res->json('detail');
            $message = is_string($detail) ? $detail : 'The blocked list could not be changed (HTTP '.$res->status().').';

            return response()->json(['message' => $message], in_array($res->status(), [404, 409, 422], true) ? $res->status() : 502);
        }

        return response()->json($res->json(), $res->status());
    }
}
