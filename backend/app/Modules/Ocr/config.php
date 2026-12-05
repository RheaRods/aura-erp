<?php

// Settings of the OCR module. Values come from the backend .env (see backend/app/Modules/Ocr/README.md).
return [
    // Extra middleware for every /api/ocr route, comma separated, e.g. OCR_MIDDLEWARE=auth:sanctum
    // (use the same one Rhea's procurement routes use).
    'middleware' => array_values(array_filter(array_map('trim', explode(',', (string) env('OCR_MIDDLEWARE', ''))))),

    // The deployed Supabase Edge Function that reads the OCR text with Groq. Only Laravel calls it.
    'parse_url' => env('OCR_PARSE_URL'),   // https://<project-ref>.supabase.co/functions/v1/parse-invoice
    'parse_key' => env('OCR_PARSE_KEY'),   // the project's publishable (anon) key, kept on the server only

    // PO statuses that make sense for an incoming invoice (drafts and cancelled POs are left out).
    'invoiceable_po_status' => ['sent', 'partially_received', 'received', 'confirmed', 'dispatched', 'out_for_delivery', 'delivered', 'closed'],

    // PO statuses where a delivery problem is worth showing (drafts and cancelled POs are left out).
    'exception_po_status' => ['sent', 'confirmed', 'dispatched', 'out_for_delivery', 'partially_received', 'received', 'delivered', 'closed'],

    // The allowed small shortage is NOT set here: the owner sets it on the owner screen, in tolerance_settings,
    // as fixed units or a percentage, for everything, one category or one product.

    // Days before and after a promised date on which the screen flags a commitment. Nothing is sent by itself.
    'reminder_days' => array_values(array_filter(array_map('intval', explode(',', (string) env('OCR_REMINDER_DAYS', '1,3,7'))))),

    // ---- emails to suppliers about a delivery problem ----
    // Plain email only. The supplier replies in their own inbox and the manager types the reply into AURA;
    // there is no supplier page and no link for them to click. Sending uses Laravel's own MAIL_* settings.
    // OFF until the mailbox is set up: nothing is sent and the screen says so plainly.
    'mail_enabled' => (bool) env('OCR_MAIL_ENABLED', false),
    'mail_from' => env('OCR_MAIL_FROM'),                       // the address the supplier sees, if not MAIL_FROM_ADDRESS
    'mail_from_name' => env('OCR_MAIL_FROM_NAME', 'AURA Goa Store'),
    'mail_reply_to' => env('OCR_MAIL_REPLY_TO'),               // where the supplier's reply should land
    // While testing: send every supplier email to this inbox instead of the supplier's own address, so a
    // real supplier is never written to by accident. Leave it unset in production.
    'mail_redirect_to' => env('OCR_MAIL_REDIRECT_TO'),
    // Marks a diverted email with [TEST] so it cannot be mistaken for a real one. Set false only to show
    // the email exactly as a supplier would receive it. The diversion still happens, so nothing goes out.
    'mail_test_marker' => (bool) env('OCR_MAIL_TEST_MARKER', true),
    // Send the email before answering the browser. Needed on Vercel, where nothing runs after the reply.
    'mail_send_now' => (bool) env('OCR_MAIL_SEND_NOW', env('VERCEL') || env('AWS_LAMBDA_FUNCTION_NAME')),

    // ---- reading supplier replies out of the shop's mailbox ----
    // OFF until the mailbox is set up. Replies are filed as suggestions for a manager to confirm; nothing
    // read from an email ever changes a case on its own. Credentials live in .env, never in the code.
    'imap_enabled' => (bool) env('OCR_IMAP_ENABLED', false),
    'imap_host' => env('OCR_IMAP_HOST', 'imap.gmail.com'),
    'imap_port' => (int) env('OCR_IMAP_PORT', 993),
    'imap_encryption' => env('OCR_IMAP_ENCRYPTION', 'ssl'),
    'imap_validate_cert' => (bool) env('OCR_IMAP_VALIDATE_CERT', true),
    'imap_username' => env('OCR_IMAP_USERNAME'),
    'imap_password' => env('OCR_IMAP_PASSWORD'),            // a Gmail app password, not the account password
    'imap_folder' => env('OCR_IMAP_FOLDER', 'INBOX'),
    'imap_days' => (int) env('OCR_IMAP_DAYS', 14),          // how far back a check looks
    'imap_limit' => (int) env('OCR_IMAP_LIMIT', 40),        // most messages to fetch in one check
    'shop_name' => env('OCR_SHOP_NAME', 'AURA Goa Store'),

    // Stock is added to the stock ledger when a bill is marked as paid. OFF until the stock owner (Tanvi) has agreed:
    // set OCR_STOCK_ON_PAYMENT=true in backend/.env to switch it on.
    'stock_on_payment' => (bool) env('OCR_STOCK_ON_PAYMENT', false),
];