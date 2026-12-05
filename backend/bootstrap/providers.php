<?php

use App\Modules\Procurement\ProcurementServiceProvider;
use App\Modules\Trends\TrendsServiceProvider;
use App\Modules\Forecast\ForecastServiceProvider;
use App\Providers\AppServiceProvider;
use App\Modules\Inventory\InventoryServiceProvider;
use App\Modules\Sales\SalesServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    TrendsServiceProvider::class,
    ForecastServiceProvider::class,
    InventoryServiceProvider::class,
    SalesServiceProvider::class,
    
];



