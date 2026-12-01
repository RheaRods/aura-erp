<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\GoodsReceipt;
use App\Modules\Procurement\Models\PoLine;
use App\Modules\Procurement\Models\PurchaseOrder;

/**
 * Turns a goods receipt into a supplier performance history row.
 * Step 6 placeholder: writes nothing yet. Step 7 wires it to the
 * insert-only SupplierOrderHistoryWriter.
 */
class SupplierHistoryRecorder
{
    /** @return int|null history_id, or null if nothing was written */
    public function recordReceipt(PurchaseOrder $po, PoLine $line, GoodsReceipt $receipt): ?int
    {
        return null;
    }
}
