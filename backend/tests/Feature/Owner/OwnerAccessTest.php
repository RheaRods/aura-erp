<?php

namespace Tests\Feature\Owner;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/** Only the owner (admin) gets in, and nothing under /api/owner can write. No database is touched. */
class OwnerAccessTest extends TestCase
{
    private const USER = '01a235df-8e3e-7ac4-9dbf-96809eea3f82';

    private function actAs(?string $role): void
    {
        config([
            'procurement.access_code' => null,
            'procurement.acting_user.id' => $role === null ? null : self::USER,
            'procurement.acting_user.role' => $role,
        ]);
    }

    /** @return list<string> */
    private function urls(): array
    {
        return ['sales/summary', 'sales/trend', 'sales/top-products', 'sales/by-category', 'inventory', 'inventory/health', 'activity'];
    }

    public function test_nobody_configured_is_refused(): void
    {
        $this->actAs(null);
        foreach ($this->urls() as $u) {
            $this->getJson("/api/owner/{$u}")->assertStatus(403);
        }
    }

    public function test_manager_and_buyer_are_refused_on_every_route(): void
    {
        foreach (['manager', 'staff', 'buyer'] as $role) {
            $this->actAs($role);
            foreach ($this->urls() as $u) {
                $this->getJson("/api/owner/{$u}")->assertStatus(403);
            }
        }
    }

    public function test_the_admin_gets_past_the_guard(): void
    {
        $this->actAs('admin');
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

    public function test_every_owner_route_is_read_only(): void
    {
        $checked = 0;
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/owner')) {
                continue;
            }
            $this->assertSame(['GET', 'HEAD'], $route->methods(), $route->uri().' must be GET only');
            $checked++;
        }
        $this->assertGreaterThanOrEqual(7, $checked);
    }
}
