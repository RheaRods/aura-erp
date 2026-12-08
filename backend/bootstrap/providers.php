<?php

use App\Modules\Auth\AuthServiceProvider;
use App\Modules\Ocr\OcrServiceProvider;
use App\Modules\Owner\OwnerServiceProvider;
use App\Modules\Procurement\ProcurementServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    OcrServiceProvider::class,
    AuthServiceProvider::class,
    OwnerServiceProvider::class,
];