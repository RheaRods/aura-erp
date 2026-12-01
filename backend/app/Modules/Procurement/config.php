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

    /*
    | Business hours used for vendor reply deadlines (PO "mark as sent").
    | days: ISO weekdays (1 = Monday ... 7 = Sunday).
    */
    'business_hours' => [
        'timezone' => env('PROCUREMENT_TIMEZONE', 'Asia/Kolkata'),
        'start' => env('PROCUREMENT_BUSINESS_START', '09:00'),
        'end' => env('PROCUREMENT_BUSINESS_END', '20:00'),
        'days' => array_map('intval', explode(',', env('PROCUREMENT_BUSINESS_DAYS', '1,2,3,4,5,6'))),
    ],

    /*
    | Vendor reply window per procurement_requests.priority, in business hours:
    | Urgent 1h, High 2h, Normal (medium) 3h, Low 6h.
    | Mirrored for display in frontend/src/modules/procurement/utils/format.js (REPLY_HOURS).
    */
    'reply_timeout_hours' => [
        'urgent' => 1,
        'high' => 2,
        'medium' => 3,
        'low' => 6,
    ],

    // Fallback POs auto-approve only if their total is within the approver's
    // approval_thresholds limit AND at most this % above the approved amount.
    'fallback_max_increase_pct' => 10,

    // Can the same user request and approve? Off by default. While there is
    // a single .env acting user, set PROCUREMENT_ALLOW_SELF_APPROVAL=true to test.
    'allow_self_approval' => (bool) env('PROCUREMENT_ALLOW_SELF_APPROVAL', false),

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
