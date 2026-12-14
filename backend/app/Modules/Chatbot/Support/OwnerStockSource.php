<?php

namespace App\Modules\Chatbot\Support;

use App\Modules\Chatbot\Contracts\StockSource;
use App\Modules\Owner\Services\InventoryReport;

/**
 * Reads stock through the Owner module's InventoryReport, so "low", "out" and "unknown" mean exactly what they mean
 * on the Owner console (newest stock_ledger row against item_master.reorder_level). Nothing is written.
 */
final class OwnerStockSource implements StockSource
{
    public function __construct(private readonly InventoryReport $report) {}

    public function list(array $filters): array
    {
        return $this->report->list($filters);
    }

    public function health(): array
    {
        return $this->report->health();
    }
}
