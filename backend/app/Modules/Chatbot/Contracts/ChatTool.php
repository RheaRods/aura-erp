<?php

namespace App\Modules\Chatbot\Contracts;

/**
 * One READ-ONLY thing the assistant may look up. Laravel runs it; the AI service
 * never touches the database. Implementations must use existing services/models
 * and must not write anything.
 */
interface ChatTool
{
    /** snake_case, unique, e.g. "get_low_stock". */
    public function name(): string;

    /** Plain English, shown to the AI so it can choose. */
    public function description(): string;

    /** JSON-schema-like description of the arguments, shown to the AI. */
    public function parameters(): array;

    /** Laravel validation rules for the arguments. Anything not listed here is dropped. */
    public function rules(): array;

    /**
     * @param  array  $args  already validated (only keys named in rules())
     * @return array JSON-serialisable data, small enough to send to the AI service
     */
    public function run(array $args): array;
}
