<?php

namespace Tests\Feature\Procurement;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** An online backend is closed without the right access code. No DB. */
class AccessCodeTest extends TestCase
{
    private const CODE = 'correct-horse-battery';

    /** @return array<string, array{string, ?string, ?string, int}> environment, code on the server, code sent, status */
    public static function cases(): array
    {
        return [
            'on a developer computer no code is needed' => ['local', null, null, 422],
            'online without a code set: closed' => ['production', null, null, 503],
            'online with a short code: closed, even if it is right' => ['production', 'short', 'short', 503],
            'online, no code sent' => ['production', self::CODE, null, 401],
            'online, wrong code' => ['production', self::CODE, self::CODE.'x', 401],
            'online, right code' => ['production', self::CODE, self::CODE, 422],
            'a code set on a developer computer counts too' => ['local', self::CODE, null, 401],
        ];
    }

    #[DataProvider('cases')]
    public function test_who_gets_in(string $env, ?string $set, ?string $sent, int $status): void
    {
        $this->app->detectEnvironment(fn () => $env);
        config(['procurement.access_code' => $set]);
        // 422 = got in: the list refuses this filter before it touches the database
        $this->getJson('/api/procurement/purchase-orders?stage=nonsense', $sent === null ? [] : ['X-Access-Code' => $sent])->assertStatus($status);
    }

    public function test_every_procurement_route_asks_for_the_code(): void
    {
        config(['procurement.access_code' => self::CODE]);
        $id = '01a235df-8e3e-7ac4-9dbf-96809eea3f82';
        $checked = 0;
        foreach (app('router')->getRoutes() as $route) {
            if (str_starts_with($route->uri(), 'api/')) {
                $path = preg_replace(['/\{(supplier|product)\}/', '/\{\w+\}/'], ['1', $id], $route->uri());
                $this->json($route->methods()[0], $path)->assertStatus(401);
                $checked++;
            }
        }
        $this->assertGreaterThan(25, $checked);
    }
}
