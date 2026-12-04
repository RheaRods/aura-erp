<?php

use App\Modules\Procurement\ProcurementServiceProvider;
use App\Modules\VendorDiscovery\VendorDiscoveryServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    VendorDiscoveryServiceProvider::class,
];