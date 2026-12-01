<?php

// Procurement module config, merged as config('procurement.*') by
// ProcurementServiceProvider. env() is only read here.

return [

    /*
    | Acting user, until the shared app login (Sanctum) lands.
    | user_id must be a user_profiles.id (uuid): every procurement user column
    | (requested_by, created_by, approved_by, received_by, audit_log.user_id)
    | references user_profiles. role: buyer | manager | admin ("staff" is
    | accepted and mapped to "buyer").
    */
    'acting_user' => [
        'id' => env('PROCUREMENT_ACTING_USER_ID'),
        'role' => env('PROCUREMENT_ACTING_ROLE'),
    ],

    /*
    | Which purchase_orders_status_check is live: "legacy" (today: draft, sent,
    | partially_received, received, closed, cancelled) or "v2" (after the DB
    | owner applies the P1 status migration). See Support/PurchaseOrderStatus.
    */
    'po_status_check' => env('PROCUREMENT_PO_STATUS_CHECK', 'legacy'),

    /*
    | Safety lock for the shared Supabase DB. While false (the default),
    | migrate / migrate:* / db:seed / db:wipe / schema:dump refuse to run on a
    | pgsql connection. Only the DB owner flips this, on purpose.
    */
    'allow_db_schema_commands' => (bool) env('PROCUREMENT_ALLOW_DB_SCHEMA_COMMANDS', false),

    'agents' => [
        'url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),
        'token' => env('AGENTS_API_TOKEN'),
        'timeout_seconds' => 3,
    ],

    'suppliers' => [
        'per_page_default' => 25,
        'per_page_max' => 100,
    ],
];
