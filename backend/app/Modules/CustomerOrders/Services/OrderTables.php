<?php

namespace App\Modules\CustomerOrders\Services;

use Illuminate\Support\Facades\Schema;

/** Whether the DB owner has run B2C1 yet: all four order tables must be there. */
class OrderTables
{
    public const TABLES = ['customer_orders', 'customer_order_items', 'stock_reservations', 'customer_order_events'];

    public function ready(): bool
    {
        foreach (self::TABLES as $table) {
            if (! Schema::hasTable($table)) {
                return false;
            }
        }

        return true;
    }
}
