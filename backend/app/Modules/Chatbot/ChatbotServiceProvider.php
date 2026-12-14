<?php

namespace App\Modules\Chatbot;

use App\Modules\Chatbot\Contracts\StockSource;
use App\Modules\Chatbot\Services\ChatbotAgentsClient;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\OwnerStockSource;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class ChatbotServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/config.php', 'chatbot');

        $this->app->singleton(ChatbotAgentsClient::class, fn () => ChatbotAgentsClient::fromConfig());
        $this->app->bind(StockSource::class, OwnerStockSource::class);
        $this->app->singleton(ToolRegistry::class, fn () => ToolRegistry::fromConfig());
    }

    public function boot(): void
    {
        // One bucket per signed-in person, so one busy user cannot use up everybody's questions.
        // It protects the AI quota. (The address is only a fallback: the route needs a sign-in first.)
        RateLimiter::for('chatbot', function (Request $request) {
            return Limit::perMinute((int) config('chatbot.rate_limit_per_minute', 20))
                ->by('chatbot:'.($request->user()?->getAuthIdentifier() ?? $request->ip()));
        });

        // Each person signs in (Sanctum token from /api/auth/login); "role" comes from the Auth module.
        // No access code and no shared acting user. If the list of allowed roles is ever empty, only admins get in.
        $roles = array_values(array_filter((array) config('chatbot.allowed_roles', []))) ?: ['admin'];
        Route::prefix('api/chatbot')
            ->middleware(['api', 'auth:sanctum', 'role:'.implode(',', $roles)])
            ->name('chatbot.')
            ->group(__DIR__.'/routes.php');
    }
}
