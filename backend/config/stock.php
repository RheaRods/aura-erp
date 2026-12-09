<?php

/*
 * How stock moves. New file: adding it changes nothing until post_on_receipt is turned on.
 *
 * The rule: stock moves when goods are RECEIVED AND ACCEPTED, never when a bill is paid.
 * Damaged units never become stock; they go to blocked_stock.
 */

return [

    // Turn stock posting at goods receipt ON. Keep this false until Procurement has wired the call in and
    // the report below reads correctly. When you turn it on, turn OCR_STOCK_ON_PAYMENT off in the same
    // change, or stock would be counted twice. StockPostingService refuses to post while both are on.
    'post_on_receipt' => (bool) env('STOCK_POST_ON_RECEIPT', false),

    // The transaction_type written to stock_ledger when goods are accepted.
    // RESTOCK is what the ledger already uses, so reports keep working.
    'receipt_type' => env('STOCK_RECEIPT_TYPE', 'RESTOCK'),

    // The type used when a corrected receipt posts a difference, which can be negative.
    // Leave it as RESTOCK unless the Inventory owner adds an ADJUSTMENT type to their reports.
    'correction_type' => env('STOCK_CORRECTION_TYPE', 'RESTOCK'),

];