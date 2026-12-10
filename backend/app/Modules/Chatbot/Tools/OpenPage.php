<?php

namespace App\Modules\Chatbot\Tools;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\SuggestsActions;
use App\Modules\Chatbot\Support\PageCatalog;
use Illuminate\Validation\Rule;

/**
 * READ-ONLY: leads the manager to a page of the app. Looks nothing up and changes nothing:
 * the answer carries a button, and the manager decides whether to press it.
 */
final class OpenPage implements ChatTool, SuggestsActions
{
    public function name(): string
    {
        return 'open_page';
    }

    public function description(): string
    {
        return 'Show the manager a button that opens a page or tab of the store app. It looks nothing up. Use it when the manager asks '
            .'to open, show, go to or find a page, or asks about something that has its own page but no lookup here (sales, stock, '
            .'accounts and invoices, forecasts, approvals, requests). Pages: '.implode(', ', array_map(
                fn (string $k) => $k.' ('.PageCatalog::label($k).')', PageCatalog::keys(),
            )).'.';
    }

    public function parameters(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'page' => ['type' => 'string', 'enum' => PageCatalog::keys(), 'description' => 'Which page to offer.'],
            ],
            'required' => ['page'],
        ];
    }

    public function rules(): array
    {
        return ['page' => ['required', 'string', Rule::in(PageCatalog::keys())]];
    }

    public function run(array $args): array
    {
        $key = (string) $args['page'];

        return [
            'opened' => PageCatalog::label($key),
            'note' => PageCatalog::chatCanRead($key)
                ? 'A button that opens this page is shown below the answer.'
                : 'A button that opens this page is shown below the answer. The figures on this page cannot be read in this chat yet.',
        ];
    }

    public function actions(array $args, array $data): array
    {
        return [(string) $args['page']];
    }
}
