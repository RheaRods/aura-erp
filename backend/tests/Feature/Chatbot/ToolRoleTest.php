<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\RestrictsToRoles;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatbotException;
use Tests\TestCase;

/** Some tools are for the owner (admin) only: hidden from the AI for other roles, and refused again at run time. No DB. */
class ToolRoleTest extends TestCase
{
    private function open(): ChatTool
    {
        return new class implements ChatTool
        {
            public function name(): string { return 'open_tool'; }
            public function description(): string { return 'Open to all.'; }
            public function parameters(): array { return ['type' => 'object']; }
            public function rules(): array { return []; }
            public function run(array $args): array { return ['ok' => true]; }
        };
    }

    private function adminOnly(): ChatTool
    {
        return new class implements ChatTool, RestrictsToRoles
        {
            public function name(): string { return 'admin_tool'; }
            public function description(): string { return 'Owner only.'; }
            public function parameters(): array { return ['type' => 'object']; }
            public function rules(): array { return []; }
            public function run(array $args): array { return ['secret' => 1]; }
            public function allowedRoles(): array { return ['admin']; }
        };
    }

    private function names(array $described): array
    {
        return array_column($described, 'name');
    }

    public function test_a_manager_is_not_even_told_about_an_admin_only_tool(): void
    {
        $registry = new ToolRegistry([$this->open(), $this->adminOnly()]);

        $this->assertSame(['open_tool'], $this->names($registry->describe('manager')));
        $this->assertSame(['open_tool'], $this->names($registry->describe('buyer')));
        $this->assertSame(['open_tool', 'admin_tool'], $this->names($registry->describe('admin')));
    }

    public function test_without_a_role_nothing_is_hidden(): void
    {
        $registry = new ToolRegistry([$this->open(), $this->adminOnly()]);

        $this->assertSame(['open_tool', 'admin_tool'], $this->names($registry->describe()));
    }

    public function test_a_manager_who_asks_for_an_admin_tool_by_name_is_refused(): void
    {
        $registry = new ToolRegistry([$this->open(), $this->adminOnly()]);

        try {
            $registry->execute('admin_tool', [], 'manager');
            $this->fail('A manager must not run an admin-only tool.');
        } catch (ChatbotException $e) {
            $this->assertSame('tool_not_allowed', $e->reason);
        }
        $this->assertSame(['secret' => 1], $registry->execute('admin_tool', [], 'admin'));
        $this->assertSame(['ok' => true], $registry->execute('open_tool', [], 'manager'));
    }
}
