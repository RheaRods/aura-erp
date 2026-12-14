<?php

namespace Tests\Feature\Chatbot;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\ChatbotException;
use LogicException;
use Tests\TestCase;

/** The fixed list of tools the AI may pick from. No DB. */
class ToolRegistryTest extends TestCase
{
    private function tool(string $name = 'echo_tool'): ChatTool
    {
        return new class($name) implements ChatTool
        {
            public function __construct(private readonly string $name) {}

            public function name(): string
            {
                return $this->name;
            }

            public function description(): string
            {
                return 'Test tool.';
            }

            public function parameters(): array
            {
                return ['type' => 'object'];
            }

            public function rules(): array
            {
                return ['limit' => ['nullable', 'integer', 'between:1,10']];
            }

            public function run(array $args): array
            {
                return ['args' => $args];
            }
        };
    }

    public function test_it_describes_its_tools_to_the_ai(): void
    {
        $registry = new ToolRegistry([$this->tool('a_tool'), $this->tool('b_tool')]);

        $this->assertSame(['a_tool', 'b_tool'], $registry->names());
        $this->assertSame(['name' => 'a_tool', 'description' => 'Test tool.', 'parameters' => ['type' => 'object']], $registry->describe()[0]);
    }

    public function test_two_tools_cannot_share_a_name(): void
    {
        $this->expectException(LogicException::class);
        new ToolRegistry([$this->tool(), $this->tool()]);
    }

    public function test_execute_keeps_only_validated_arguments(): void
    {
        $registry = new ToolRegistry([$this->tool()]);

        $this->assertSame(['args' => ['limit' => 5]], $registry->execute('echo_tool', ['limit' => 5, 'raw_sql' => 'select 1']));
    }

    public function test_execute_refuses_unknown_tools_and_bad_arguments(): void
    {
        $registry = new ToolRegistry([$this->tool()]);

        foreach ([['nope', []], ['echo_tool', ['limit' => 99]]] as [$name, $args]) {
            try {
                $registry->execute($name, $args);
                $this->fail('should have been refused');
            } catch (ChatbotException $e) {
                $this->assertSame(502, $e->render()->getStatusCode());
            }
        }
    }

    public function test_the_default_registry_holds_exactly_the_configured_read_only_tools(): void
    {
        $registry = app(ToolRegistry::class);

        $this->assertSame(['get_suppliers', 'get_purchase_orders', 'get_stock', 'open_page'], $registry->names());
        $this->assertSame(array_map(fn (string $class) => app($class)->name(), config('chatbot.tools')), $registry->names());
        foreach ($registry->describe() as $tool) {
            $this->assertNotSame('', $tool['description']);
            $this->assertSame('object', $tool['parameters']['type']);
            $this->assertNotEmpty($tool['parameters']['properties']);
        }
    }
}
