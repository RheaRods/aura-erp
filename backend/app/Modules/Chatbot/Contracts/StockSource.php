<?php

namespace App\Modules\Chatbot\Contracts;

/**
 * Where the assistant reads stock from. One small seam so the tool can be tested without the shared
 * PostgreSQL database, and so a change of stock source (an open team decision) touches one class only.
 * READ-ONLY.
 */
interface StockSource
{
    /**
     * @param  array{search?:?string,stock_status?:?string,sort?:?string,dir?:?string,per_page?:int}  $filters
     * @return array{data: list<array<string, mixed>>, meta: array{total: int}}
     */
    public function list(array $filters): array;

    /** @return array{in_stock: int, low: int, out: int, unknown: int, total: int} */
    public function health(): array;
}
