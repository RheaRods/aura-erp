<?php

namespace App\Modules\Ocr\Listeners;

use App\Services\StockPostingService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Posts accepted goods to stock the moment Procurement saves a goods receipt.
 *
 * WHY THIS IS A LISTENER AND NOT A CALL
 * -------------------------------------
 * Stock has to move when goods are received and accepted, never when a bill is paid. The plain way to do
 * that is one line inside Procurement's ReceiptService::record(), but that file belongs to Procurement.
 * The GoodsReceipt model already fires an Eloquent "created" event on every save, so listening for it does
 * the same job without editing a single file in another person's module.
 *
 * This is a bridge, not the destination. If Procurement later adds the direct call, delete this class and
 * its one line in OcrServiceProvider. Having both is harmless - stock_postings has a unique key per
 * receipt, so whichever runs second posts nothing - but one clear call site beats two hidden ones.
 *
 * WHY A FAILURE HERE CANNOT BREAK RECEIVING GOODS
 * -----------------------------------------------
 * The event fires inside Procurement's own transaction, which is what we want: if the receipt rolls back,
 * the stock movement goes with it. No receipt, no stock.
 *
 * Everything this class does then runs inside its own DB::transaction, which nests as a SAVEPOINT. That
 * matters for PostgreSQL: a failed statement poisons the whole transaction, and every later statement
 * fails with "current transaction is aborted" until something unwinds it. Rolling back to the savepoint is
 * what unwinds it, so Procurement's remaining work - the order line, the PO status, the audit row - still
 * commits normally. The savepoint has to wrap the WHOLE call, not just the part that writes, because a
 * failure in the first read would poison the transaction just the same.
 *
 * The catch below then swallows the error and logs it, so nothing propagates back into receiving.
 *
 * It also reads none of the columns Procurement writes after the receipt row (received_quantity, the PO
 * status), only the receipt itself and the product, price and description on the order line. So firing
 * early in record() changes nothing about what it posts.
 */
class PostStockOnGoodsReceipt
{
    public function handle(object $receipt): void
    {
        $id = $receipt->id ?? null;
        if (! $id) {
            return;
        }

        try {
            // The savepoint wraps the whole call on purpose. See the note above.
            $result = DB::transaction(
                fn () => app(StockPostingService::class)->postReceipt((string) $id, $this->actor())
            );

            if (($result['skipped'] ?? null) !== null) {
                Log::info('[stock] receipt '.$id.': '.$result['skipped']);
            }
        } catch (\Throwable $e) {
            Log::error('[stock] could not post receipt '.$id.': '.$e->getMessage());
        }
    }

    /** Whoever received the goods, for the ledger remark. Null in a queue or a console command. */
    private function actor(): ?string
    {
        $user = auth()->user();
        if (! $user) {
            return null;
        }

        return $user->name ?? $user->full_name ?? null;
    }
}