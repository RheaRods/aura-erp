<?php

namespace App\Modules\Chatbot\Contracts;

/**
 * A tool that can also say which pages of the app are worth opening after its answer.
 * It returns keys of Support\PageCatalog, never links, so the AI cannot invent a button.
 */
interface SuggestsActions
{
    /**
     * @param  array  $args  the validated arguments the tool ran with
     * @param  array  $data  what the tool returned
     * @return list<string> keys of Support\PageCatalog
     */
    public function actions(array $args, array $data): array;
}
