<?php

use App\Modules\Auth\AuthServiceProvider;
use App\Modules\Ocr\OcrServiceProvider;
use App\Modules\Procurement\ProcurementServiceProvider;
use App\Modules\VendorDiscovery\VendorDiscoveryServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    OcrServiceProvider::class,
    AuthServiceProvider::class,
    VendorDiscoveryServiceProvider::class,
];