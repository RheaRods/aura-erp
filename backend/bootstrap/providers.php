<?php

use App\Modules\Auth\AuthServiceProvider;
use App\Modules\Chatbot\ChatbotServiceProvider;
use App\Modules\Ocr\OcrServiceProvider;
use App\Modules\Owner\OwnerServiceProvider;
use App\Modules\Procurement\ProcurementServiceProvider;
use App\Modules\VendorDiscovery\VendorDiscoveryServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    OcrServiceProvider::class,
    AuthServiceProvider::class,
    ChatbotServiceProvider::class,
    OwnerServiceProvider::class,
    VendorDiscoveryServiceProvider::class,
];