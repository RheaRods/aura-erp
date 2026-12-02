<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Services\Agents\AgentsClient;
use App\Modules\Procurement\Support\AgentsUnavailable;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Laravel's side of the agents contract: whatever comes back, it's either valid or "manual mode". No DB. */
class AgentsClientTest extends TestCase
{
    private const META = ['agent' => 'a', 'model' => 'fake', 'fake' => true, 'generated_at' => '2026-12-02T06:00:00+00:00', 'duration_ms' => 5, 'dropped_statements' => 0];
    private const INPUT = ['candidates' => [['supplier_id' => 1], ['supplier_id' => 2]], 'code_top3' => [1, 2]];

    private function client(?string $token = 'secret'): AgentsClient
    {
        return new AgentsClient('http://agents.test', $token);
    }

    private static function analysis(int $id, array $change = []): array
    {
        return $change + ['supplier_id' => $id, 'flag' => 'green', 'reasons' => ['Fine.'], 'patterns' => [], 'data_gaps' => []];
    }

    private static function selection(array $ids, ?string $why = null): array
    {
        return [
            'picks' => array_map(fn ($id, $i) => ['rank' => $i + 1, 'supplier_id' => $id, 'rationale' => 'Good.', 'caution' => null], $ids, array_keys($ids)),
            'left_out' => [], 'difference_reason' => $why,
        ];
    }

    private static function reading(array $change = []): array
    {
        return $change + ['intent' => 'confirm', 'counter_price' => null, 'counter_qty' => null, 'new_delivery_date' => null,
            'confidence' => 0.95, 'summary' => 'Confirmed.', 'needs_review' => false, 'review_reasons' => []];
    }

    public function test_sends_the_token_and_returns_only_known_fields(): void
    {
        Http::fake(['*' => Http::response(['meta' => self::META, 'result' => ['suppliers' => [self::analysis(1, ['composite' => 99]), self::analysis(2)]]])]);
        $out = $this->client()->supplierPerformance(self::INPUT);

        $this->assertSame([1, 2], array_keys($out['result']));
        $this->assertArrayNotHasKey('composite', $out['result'][1]);
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer secret') && $r->url() === 'http://agents.test/procurement/supplier-performance');
    }

    public static function unusable(): array
    {
        $ok = fn ($result) => Http::response(['meta' => self::META, 'result' => $result]);

        return [
            'not JSON' => [fn () => Http::response('Sure! Here you go')],
            'no meta' => [fn () => Http::response(['result' => ['suppliers' => [self::analysis(1), self::analysis(2)]]])],
            'supplier missing' => [fn () => $ok(['suppliers' => [self::analysis(1)]])],
            'unknown supplier' => [fn () => $ok(['suppliers' => [self::analysis(1), self::analysis(9)]])],
            'unknown flag' => [fn () => $ok(['suppliers' => [self::analysis(1, ['flag' => 'blue']), self::analysis(2)]])],
            'no reasons' => [fn () => $ok(['suppliers' => [self::analysis(1, ['reasons' => []]), self::analysis(2)]])],
            'invalid output (502)' => [fn () => Http::response(['error' => 'invalid_output', 'message' => 'x'], 502)],
            'model down (503)' => [fn () => Http::response(['error' => 'llm_unavailable', 'message' => 'x'], 503)],
            'wrong token (401)' => [fn () => Http::response(['detail' => 'x'], 401)],
        ];
    }

    #[DataProvider('unusable')]
    public function test_anything_else_means_manual_mode(callable $response): void
    {
        Http::fake(['*' => $response()]);
        try {
            $this->client()->supplierPerformance(self::INPUT);
            $this->fail('Accepted an unusable answer.');
        } catch (AgentsUnavailable $e) {
            $this->assertStringStartsWith('AI unavailable – manual mode.', $e->getMessage());
            $this->assertSame(503, $e->render()->getStatusCode());
        }
    }

    /** A real closed port: Laravel's simulated connection failure crashes PHP under WAMP's Xdebug 3.3.0alpha3. */
    public function test_service_down_means_manual_mode(): void
    {
        $client = new AgentsClient('http://127.0.0.1:1', 'secret');
        $this->assertFalse($client->status()['ok']);
        $this->expectException(AgentsUnavailable::class);
        $client->supplierPerformance(self::INPUT);
    }

    public function test_no_token_means_no_call(): void
    {
        Http::fake();
        $this->assertFalse($this->client('')->status()['ok']);
        $this->expectException(AgentsUnavailable::class);
        try {
            $this->client('')->supplierPerformance(self::INPUT);
        } finally {
            Http::assertNothingSent();
        }
    }

    public function test_selection_must_use_the_candidates_and_explain_a_different_order(): void
    {
        $try = function (array $selection): bool {
            Http::swap(new \Illuminate\Http\Client\Factory);
            Http::fake(['*' => Http::response(['meta' => self::META, 'result' => $selection])]);
            try {
                $this->client()->vendorSelection(self::INPUT);

                return true;
            } catch (AgentsUnavailable) {
                return false;
            }
        };
        $this->assertTrue($try(self::selection([1, 2])));
        $this->assertTrue($try(self::selection([2, 1], 'Faster.')));
        $this->assertFalse($try(self::selection([2, 1])));
        $this->assertFalse($try(self::selection([1, 9], 'Better.')));
        $this->assertFalse($try(self::selection([1])));
    }

    public function test_a_reading_is_checked_against_the_message(): void
    {
        $read = function (array $reading, string $text): ?array {
            Http::swap(new \Illuminate\Http\Client\Factory);
            Http::fake(['*' => Http::response(['meta' => self::META, 'result' => self::reading($reading)])]);
            try {
                return $this->client()->classifyReply(['reply_text' => $text])['result'];
            } catch (AgentsUnavailable) {
                return null;
            }
        };
        $this->assertFalse($read([], 'Confirmed')['needs_review']);
        $this->assertTrue($read(['confidence' => 0.69], 'Confirmed')['needs_review']);   // even if the service says no
        $this->assertTrue($read(['intent' => 'unclear'], 'hmm')['needs_review']);
        $this->assertEquals(1152.5, $read(['intent' => 'counter', 'counter_price' => 1152.5], 'Rs. 1,152.50 each')['counter_price']);
        $this->assertNull($read(['intent' => 'counter', 'counter_price' => 1], 'Price is 152'));
        $this->assertNull($read(['intent' => 'pay_me'], 'Confirmed'));
    }
}
