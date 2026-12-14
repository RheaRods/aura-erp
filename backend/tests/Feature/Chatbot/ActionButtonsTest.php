<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Auth\Models\AppUser;
use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\SuggestsActions;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatbotException;
use App\Modules\Chatbot\Support\PageCatalog;
use App\Modules\Chatbot\Tools\GetPurchaseOrders;
use App\Modules\Chatbot\Tools\GetSuppliers;
use App\Modules\Chatbot\Tools\OpenPage;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Buttons that open a page: they come from the tool that ran, never from the AI's words. No DB, no real AI. */
class ActionButtonsTest extends TestCase
{
    private const META = ['agent' => 'chatbot', 'model' => 'fake', 'fake' => true, 'generated_at' => '2026-12-10T06:00:00+00:00', 'duration_ms' => 5, 'dropped_statements' => 0];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'chatbot.agents.url' => 'http://agents.test',
            'chatbot.agents.token' => 'secret',
        ]);
        $this->signInAs('manager');
    }

    /** Stands in for a real login: no database is touched. */
    private function signInAs(string $role): void
    {
        $user = new AppUser(['name' => 'Test', 'email' => 'test@example.com', 'role' => $role]);
        $user->user_id = 7;
        Sanctum::actingAs($user, ['*']);
    }

    /** @param  list<string>  $keys */
    private function toolSuggesting(array $keys): ChatTool
    {
        return new class($keys) implements ChatTool, SuggestsActions
        {
            public function __construct(private array $keys) {}

            public function name(): string
            {
                return 'pointing_tool';
            }

            public function description(): string
            {
                return 'Test tool.';
            }

            public function parameters(): array
            {
                return ['type' => 'object', 'properties' => []];
            }

            public function rules(): array
            {
                return [];
            }

            public function run(array $args): array
            {
                return ['items' => []];
            }

            public function actions(array $args, array $data): array
            {
                return $this->keys;
            }
        };
    }

    private function turn(ToolRegistry $registry, string $tool = 'pointing_tool', array $args = []): \Illuminate\Testing\TestResponse
    {
        $this->app->instance(ToolRegistry::class, $registry);
        Http::fake([
            'agents.test/chatbot/plan' => Http::response(['meta' => self::META, 'result' => ['tool' => $tool, 'args' => $args, 'reply' => null]]),
            'agents.test/chatbot/compose' => Http::response(['meta' => self::META, 'result' => ['reply' => 'Here you go.']]),
        ]);

        return $this->postJson('/api/chatbot/message', ['message' => 'x'])->assertOk();
    }

    // ------------------------------------------------------------ the page list

    public function test_a_button_names_the_page_and_the_procurement_tab(): void
    {
        $this->assertSame(
            [['type' => 'open_page', 'label' => 'Open Suppliers', 'page' => 'procurement', 'tab' => 'suppliers']],
            PageCatalog::buttons(['suppliers']),
        );
        $this->assertSame(
            [['type' => 'open_page', 'label' => 'Open Sales & POS', 'page' => 'sales', 'tab' => null]],
            PageCatalog::buttons(['sales']),
        );
    }

    public function test_unknown_keys_are_dropped_repeats_removed_and_at_most_three_kept(): void
    {
        $this->assertSame([], PageCatalog::buttons(['https://evil.example', 'delete_everything', '']));
        $this->assertCount(1, PageCatalog::buttons(['suppliers', 'suppliers']));
        $this->assertCount(3, PageCatalog::buttons(['dashboard', 'inventory', 'sales', 'accounts', 'suppliers']));
    }

    public function test_every_catalog_page_exists_in_the_apps_menu(): void
    {
        $menu = ['dashboard', 'inventory', 'procurement', 'sales', 'accounts'];
        $tabs = ['requests', 'ranking', 'orders', 'deliveries', 'suppliers', 'approvals'];
        foreach (PageCatalog::keys() as $key) {
            $b = PageCatalog::buttons([$key])[0];
            $this->assertContains($b['page'], $menu, $key);
            $this->assertTrue($b['tab'] === null || ($b['page'] === 'procurement' && in_array($b['tab'], $tabs, true)), $key);
        }
    }

    // ---------------------------------------------------------- the chat reply

    public function test_a_tools_buttons_come_back_with_the_reply(): void
    {
        $this->turn(new ToolRegistry([$this->toolSuggesting(['suppliers'])]))
            ->assertJson(['reply' => 'Here you go.', 'tools_used' => ['pointing_tool'], 'actions' => [
                ['type' => 'open_page', 'label' => 'Open Suppliers', 'page' => 'procurement', 'tab' => 'suppliers'],
            ]]);
    }

    public function test_a_page_the_list_does_not_know_never_becomes_a_button(): void
    {
        $this->turn(new ToolRegistry([$this->toolSuggesting(['javascript:alert(1)', 'secret_admin'])]))
            ->assertJson(['actions' => []]);
    }

    public function test_a_reply_without_a_tool_has_no_buttons(): void
    {
        $this->app->instance(ToolRegistry::class, new ToolRegistry([$this->toolSuggesting(['suppliers'])]));
        Http::fake(['agents.test/chatbot/plan' => Http::response(['meta' => self::META, 'result' => ['tool' => null, 'reply' => 'Hello!']])]);

        $this->postJson('/api/chatbot/message', ['message' => 'hi'])->assertOk()->assertJson(['actions' => []]);
    }

    // ----------------------------------------------------- the real tools

    public function test_the_supplier_tool_points_to_suppliers(): void
    {
        $this->assertSame(['suppliers'], (new GetSuppliers)->actions([], []));
    }

    public function test_the_order_tool_points_to_orders_and_to_deliveries_for_orders_on_their_way(): void
    {
        $tool = new GetPurchaseOrders;
        $this->assertSame(['purchase_orders'], $tool->actions([], []));
        $this->assertSame(['purchase_orders'], $tool->actions(['status' => 'draft'], []));
        $this->assertSame(['purchase_orders', 'deliveries'], $tool->actions(['status' => 'dispatched'], []));
        $this->assertSame(['purchase_orders', 'deliveries'], $tool->actions(['status' => 'out_for_delivery'], []));
    }

    // -------------------------------------------------------- the open_page tool

    public function test_open_page_leads_to_the_page_and_says_when_the_chat_cannot_read_it(): void
    {
        $tool = new OpenPage;

        $sales = $tool->run(['page' => 'sales']);
        $this->assertSame('Sales & POS', $sales['opened']);
        $this->assertStringContainsString('cannot be read in this chat', $sales['note']);
        $this->assertSame(['sales'], $tool->actions(['page' => 'sales'], $sales));

        $this->assertStringNotContainsString('cannot be read', $tool->run(['page' => 'suppliers'])['note']);
    }

    public function test_open_page_only_accepts_pages_from_the_list(): void
    {
        $registry = new ToolRegistry([new OpenPage]);

        $out = $registry->executeWithActions('open_page', ['page' => 'inventory']);
        $this->assertSame(['inventory'], $out['actions']);

        $this->expectException(ChatbotException::class);
        $registry->executeWithActions('open_page', ['page' => 'https://evil.example']);
    }

    public function test_open_page_describes_every_page_to_the_ai(): void
    {
        $tool = new OpenPage;
        $this->assertSame(PageCatalog::keys(), $tool->parameters()['properties']['page']['enum']);
        foreach (PageCatalog::keys() as $key) {
            $this->assertStringContainsString($key, $tool->description());
        }
    }

    public function test_the_default_registry_can_lead_to_a_page_end_to_end(): void
    {
        $this->turn(app(ToolRegistry::class), 'open_page', ['page' => 'accounts'])
            ->assertJson(['tools_used' => ['open_page'], 'actions' => [
                ['type' => 'open_page', 'label' => 'Open Accounts / Invoices', 'page' => 'accounts', 'tab' => null],
            ]]);
    }
}
