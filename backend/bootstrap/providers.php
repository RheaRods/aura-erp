<?php

use App\Modules\Ocr\OcrServiceProvider;
use App\Modules\Owner\OwnerServiceProvider;
use App\Modules\Procurement\ProcurementServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    OcrServiceProvider::class,
    OwnerServiceProvider::class,
];