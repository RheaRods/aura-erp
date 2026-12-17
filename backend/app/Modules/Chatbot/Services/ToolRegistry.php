<?php

namespace App\Modules\Chatbot\Services;

use App\Modules\Chatbot\Contracts\ChatTool;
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

    /** What the AI service is told it can choose from. @return list<array{name: string, description: string, parameters: array}> */
    public function describe(): array
    {
        return array_values(array_map(
            fn (ChatTool $t) => ['name' => $t->name(), 'description' => $t->description(), 'parameters' => $t->parameters()],
            $this->tools,
        ));
    }

    /** @throws ChatbotException unknown tool or arguments that break the tool's rules */
    public function execute(string $name, array $args): array
    {
        return $this->executeWithActions($name, $args)['data'];
    }

    /**
     * Same as execute(), and also the page keys the tool suggests opening (see Support\PageCatalog).
     *
     * @return array{data: array, actions: list<string>}
     *
     * @throws ChatbotException unknown tool or arguments that break the tool's rules
     */
    public function executeWithActions(string $name, array $args): array
    {
        $tool = $this->tools[$name] ?? throw new ChatbotException('The assistant asked for something I am not allowed to look up.', 502, 'unknown_tool');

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
