<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Events calendar. The calendar file lives with the agents service (the Trend Analyzer
 * reads it on every scan), so Laravel validates the request and passes it on.
 */
class EventsController extends Controller
{
    private const RULES = [
        'name' => ['required', 'string', 'min:2', 'max:80'],
        'date' => ['required', 'date_format:Y-m-d'],
        'date_type' => ['sometimes', 'in:fixed,movable'],
        'region' => ['sometimes', 'string', 'min:2', 'max:40'],
        'keywords' => ['required', 'array', 'min:1', 'max:15'],
        'keywords.*.keyword' => ['required', 'string', 'min:2', 'max:60'],
        'keywords.*.category' => ['sometimes', 'nullable', 'string', 'max:60'],
    ];

    public function index(): JsonResponse
    {
        return $this->forward('get', '/trends/events');
    }

    public function store(Request $request): JsonResponse
    {
        return $this->forward('post', '/trends/events', $request->validate(self::RULES));
    }

    /** PUT /api/trends/events?name=..&on=YYYY-MM-DD  (body = the new details) */
    public function update(Request $request): JsonResponse
    {
        $q = $request->validate(['name' => ['required', 'string'], 'on' => ['required', 'date_format:Y-m-d']]);

        return $this->forward('put', '/trends/events', $request->validate(self::RULES), $q);
    }

    public function destroy(Request $request): JsonResponse
    {
        $q = $request->validate(['name' => ['required', 'string'], 'on' => ['required', 'date_format:Y-m-d']]);

        return $this->forward('delete', '/trends/events', null, $q);
    }

    private function forward(string $method, string $path, ?array $body = null, array $query = []): JsonResponse
    {
        try {
            $client = Http::acceptJson()->withToken((string) config('trends.agents_token'))->timeout(15);
            $url = rtrim((string) config('trends.agents_url'), '/').$path;
            $res = match ($method) {
                'get' => $client->get($url),
                'post' => $client->post($url, $body),
                'put' => $client->put($url.'?'.http_build_query($query), $body),
                'delete' => $client->delete($url, $query),
            };
        } catch (Throwable) {
            return response()->json(['message' => 'The agents service is not reachable. Is uvicorn running?'], 502);
        }

        if ($res->failed()) {
            $detail = $res->json('detail');
            $message = is_string($detail) ? $detail : 'The calendar could not be updated (HTTP '.$res->status().').';

            return response()->json(['message' => $message], in_array($res->status(), [404, 409, 422], true) ? $res->status() : 502);
        }

        return response()->json($res->json(), $res->status());
    }
}
