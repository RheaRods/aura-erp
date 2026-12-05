<?php

use App\Modules\Chatbot\ChatbotServiceProvider;
use App\Modules\Procurement\ProcurementServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ProcurementServiceProvider::class,
    ChatbotServiceProvider::class,
];
