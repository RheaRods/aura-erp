<?php

namespace App\Modules\Chatbot\Services;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\RestrictsToRoles;
use App\Modules\Chatbot\Contracts\SuggestsActions;
use App\Modules\Chatbot\Support\ChatbotException;
use Illuminate\Support\Facades\Validator;
use LogicException;

/**
 * The fixed list of tools the assistant may use. The AI proposes a tool name
 * and arguments; nothing runs unless the name is registered here and the
 * arguments pass that tool's own rules.
 */
final class ToolRegistry
{
    /** @var array<string, ChatTool> */
    private array $tools = [];

    /** @param  iterable<ChatTool>  $tools */
    public function __construct(iterable $tools = [])
    {
        foreach ($tools as $tool) {
            $this->add($tool);
        }
    }

    public static function fromConfig(): self
    {
        return new self(array_map(fn (string $class) => app($class), (array) config('chatbot.tools', [])));
    }

    public function add(ChatTool $tool): void
    {
        if (isset($this->tools[$tool->name()])) {
            throw new LogicException("Two chatbot tools are named {$tool->name()}.");
        }
        $this->tools[$tool->name()] = $tool;
    }

    /** @return list<string> */
    public function names(): array
    {
        return array_keys($this->tools);
    }

    /**
     * What the AI service is told it can choose from. With a role, tools that role may not use are left out,
     * so the AI never even sees them. Without a role (tests, tooling) every tool is listed.
     *
     * @return list<array{name: string, description: string, parameters: array}>
     */
    public function describe(?string $role = null): array
    {
        $visible = array_filter($this->tools, fn (ChatTool $t) => $this->mayUse($t, $role));

        return array_values(array_map(
            fn (ChatTool $t) => ['name' => $t->name(), 'description' => $t->description(), 'parameters' => $t->parameters()],
            $visible,
        ));
    }

    /** True when the tool is open to everyone, or the role is on its list. With no role given, nothing is hidden. */
    private function mayUse(ChatTool $tool, ?string $role): bool
    {
        if ($role === null || ! $tool instanceof RestrictsToRoles) {
            return true;
        }

        return in_array($role, $tool->allowedRoles(), true);
    }

    /** @throws ChatbotException unknown tool or arguments that break the tool's rules */
    public function execute(string $name, array $args, ?string $role = null): array
    {
        return $this->executeWithActions($name, $args, $role)['data'];
    }

    /**
     * Same as execute(), and also the page keys the tool suggests opening (see Support\PageCatalog).
     *
     * @return array{data: array, actions: list<string>}
     *
     * @throws ChatbotException unknown tool, a tool this role may not use, or arguments that break the tool's rules
     */
    public function executeWithActions(string $name, array $args, ?string $role = null): array
    {
        $tool = $this->tools[$name] ?? throw new ChatbotException('The assistant asked for something I am not allowed to look up.', 502, 'unknown_tool');

        if (! $this->mayUse($tool, $role)) {
            throw new ChatbotException('That information is only available to the owner (admin).', 403, 'tool_not_allowed');
        }

        $validator = Validator::make($args, $tool->rules());
        if ($validator->fails()) {
            throw new ChatbotException('The assistant asked for data in a way that is not allowed. Please rephrase your question.', 502, 'invalid_tool_args');
        }

        // validated() keeps only the keys the tool has rules for.
        $valid = $validator->validated();
        $data = $tool->run($valid);

        return ['data' => $data, 'actions' => $tool instanceof SuggestsActions ? array_values($tool->actions($valid, $data)) : []];
    }
}
