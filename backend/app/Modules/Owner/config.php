<?php

// Settings of the Owner module (read-only reports for the Owner Console). Merged as config('owner.*').
return [
    // Reports default to the last N days when the browser sends no dates.
    'default_range_days' => (int) env('OWNER_DEFAULT_RANGE_DAYS', 30),

    // The longest period one request may ask for, so one click cannot scan years of sales.
    'max_range_days' => (int) env('OWNER_MAX_RANGE_DAYS', 366),

    // Page sizes for the inventory and activity lists.
    'default_per_page' => 25,
    'max_per_page' => 100,
];
