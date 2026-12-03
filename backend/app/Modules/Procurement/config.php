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

    // Shared code for an online backend until the app login exists (RequireAccessCode).
    'access_code' => env('PROCUREMENT_ACCESS_CODE'),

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

    /*
    | Supplier scoring (P3): plain code, no AI. See Services/Scoring.
    */
    'scoring' => [
        // The store, for distance (haversine). Varca, Goa.
        'store' => [
            'name' => env('PROCUREMENT_STORE_NAME', 'Varca Mart, Varca'),
            'lat' => (float) env('PROCUREMENT_STORE_LAT', 15.2320),
            'lng' => (float) env('PROCUREMENT_STORE_LNG', 73.9437),
        ],
        // Composite = weighted average of the sub-scores that have data (weights renormalised).
        'weights' => [
            // reorder: THIS product's delivery record matters most
            'reorder' => ['price' => 0.25, 'on_time' => 0.25, 'quality' => 0.25, 'lead_time' => 0.15, 'rating' => 0.05, 'distance' => 0.05],
            // new_item: no product record yet; supplier's overall record + price + distance + catalogue match
            'new_item' => ['price' => 0.25, 'match' => 0.20, 'on_time' => 0.15, 'quality' => 0.15, 'distance' => 0.15, 'lead_time' => 0.05, 'rating' => 0.05],
        ],
        // Use the product's own history only when it has at least this many orders; else the supplier's overall history.
        'min_product_orders' => 3,
        'lead_time' => ['best_days' => 1, 'worst_days' => 10, 'fallback_base_days' => 1, 'fallback_km_per_day' => 150],
        'distance' => ['max_km' => 50],
        'flags' => [
            'damaged_goods_min_issues' => 2,   // >= 2 quality issues -> red
            'often_late_below_pct' => 70,      // on-time < 70% -> red
            'often_late_min_orders' => 2,      // ...once there are at least 2 orders
            'thin_history_below_orders' => 3,  // < 3 orders -> amber
            'reliable_min_orders' => 5,        // green "reliable": >= 5 orders,
            'reliable_on_time_pct' => 90,      //   >= 90% on time,
            'reliable_max_issue_pct' => 5,     //   <= 5% quality issues
            'improving_min_orders' => 4,       // green "improving": later half beats earlier half
            'improving_min_gain_pct' => 25,    //   by >= 25 points
            'improving_min_later_pct' => 75,   //   and the recent half is >= 75% good
        ],
        // Thin histories are pulled toward a neutral prior, so 1 lucky order
        // can't outrank 8 good ones: rate = (hits + prior * k) / (orders + k).
        'smoothing' => [
            'on_time' => ['prior' => 0.70, 'weight' => 3],
            'quality' => ['prior' => 0.85, 'weight' => 3],
        ],
        'confidence' => [
            'weights' => ['depth' => 0.35, 'consistency' => 0.20, 'coverage' => 0.25, 'gap' => 0.20],
            'full_depth_orders' => 10,
            'full_gap_points' => 15,
            'new_item_cap' => 0.6,
        ],
        'match_scores' => ['high' => 1.0, 'medium' => 0.6, 'low' => 0.3],
        // "Use suggested top 3": skip suppliers below this confidence or with any
        // red flag; if fewer than 3 remain, fill with the best skipped ones (labelled).
        'suggest' => ['size' => 3, 'min_confidence' => 0.5],
    ],

    'agents' => [
        'url' => env('AGENTS_URL', 'http://127.0.0.1:8001'),
        'token' => env('AGENTS_API_TOKEN'),
        'health_timeout_seconds' => (int) env('AGENTS_HEALTH_TIMEOUT', 3),
        'call_timeout_seconds' => (int) env('AGENTS_CALL_TIMEOUT', 30), // keep it above the agents' LLM_TIMEOUT_SECONDS
    ],

    // Names used in purchase order emails.
    'email' => [
        'store_name' => env('PROCUREMENT_EMAIL_STORE_NAME', 'Varca Mart'),
        'store_address' => env('PROCUREMENT_EMAIL_STORE_ADDRESS', 'Varca, Salcete, Goa, India'),
    ],

    /*
    | Emailing suppliers (P5), see Services/SupplierMailer. While redirect_to is
    | set, every email goes to that test inbox. Real suppliers are only emailed
    | when it is empty AND to_suppliers is true.
    | link_base_url: where the supplier's browser can reach this backend.
    */
    'mail' => [
        'redirect_to' => env('PROCUREMENT_MAIL_REDIRECT_TO'),
        'to_suppliers' => (bool) env('PROCUREMENT_MAIL_TO_SUPPLIERS', false),
        'link_base_url' => env('PROCUREMENT_LINK_BASE_URL')
            ?: (env('VERCEL_PROJECT_PRODUCTION_URL') ? 'https://'.env('VERCEL_PROJECT_PRODUCTION_URL') : env('APP_URL', 'http://localhost:8000')),
    ],

    // Automatic steps (P5), only for orders emailed from here: reminder halfway,
    // next supplier when the time is up or the supplier declines through the link.
    // Turn it on for ONE backend per database, and run `php artisan schedule:work`.
    'automation' => (bool) env('PROCUREMENT_AUTOMATION', false),

    'suppliers' => [
        'per_page_default' => 25,
        'per_page_max' => 100,
    ],
];
