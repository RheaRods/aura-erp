<?php

namespace Tests\Feature\Owner;

use App\Modules\Auth\Models\AppUser;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Only a signed-in admin gets in, and nothing under /api/owner can write.
 * Sanctum::actingAs() stands in for a real login, so no database is touched.
 */
class OwnerAccessTest extends TestCase
{
    private function signInAs(string $role): void
    {
        Sanctum::actingAs(new AppUser(['name' => 'Test', 'email' => 'test@example.com', 'role' => $role]), ['*']);
    }

    /** @return list<string> */
    private function urls(): array
    {
        return ['sales/summary', 'sales/trend', 'sales/top-products', 'sales/by-category', 'inventory', 'inventory/health', 'activity'];
    }

    public function test_nobody_signed_in_is_refused(): void
    {
        foreach ($this->urls() as $u) {
            $this->getJson("/api/owner/{$u}")->assertStatus(401);
        }
    }

    public function test_the_shared_access_code_alone_no_longer_opens_anything(): void
    {
        config(['procurement.access_code' => 'some-code']);
        foreach ($this->urls() as $u) {
            $this->getJson("/api/owner/{$u}", ['X-Access-Code' => 'some-code'])->assertStatus(401);
        }
    }

    public function test_manager_and_staff_are_refused_on_every_route(): void
    {
        foreach (['manager', 'staff', 'buyer'] as $role) {
            $this->signInAs($role);
            foreach ($this->urls() as $u) {
                $this->getJson("/api/owner/{$u}")->assertStatus(403);
            }
        }
    }

    public function test_the_admin_gets_past_the_guard(): void
    {
        $this->signInAs('admin');
        // 422 = got in: the dates are refused before any query runs
        $this->getJson('/api/owner/sales/summary?from=2026-12-10&to=2026-12-01')->assertStatus(422);
        $this->getJson('/api/owner/sales/summary?from=2026-02-30')->assertStatus(422);
        $this->getJson('/api/owner/sales/trend?interval=year')->assertStatus(422);
        $this->getJson('/api/owner/sales/top-products?limit=500')->assertStatus(422);
        $this->getJson('/api/owner/inventory?stock_status=empty')->assertStatus(422);
        $this->getJson('/api/owner/inventory?per_page=5000')->assertStatus(422);
        $this->getJson('/api/owner/activity?from=2026-12-10&to=2026-12-01')->assertStatus(422);
        $this->getJson('/api/owner/activity?user_id=not-a-uuid')->assertStatus(422);
    }

    public function test_every_owner_route_is_read_only_and_needs_sanctum_and_admin(): void
    {
        $checked = 0;
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/owner')) {
                continue;
            }
            $this->assertSame(['GET', 'HEAD'], $route->methods(), $route->uri().' must be GET only');
            $middleware = $route->gatherMiddleware();
            $this->assertContains('auth:sanctum', $middleware, $route->uri().' must need a signed-in user');
            $this->assertContains('role:admin', $middleware, $route->uri().' must be admin only');
            $checked++;
        }
        $this->assertGreaterThanOrEqual(7, $checked);
    }
}
