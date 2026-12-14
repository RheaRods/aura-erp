<?php

namespace App\Modules\Chatbot;

use App\Modules\Chatbot\Contracts\StockSource;
use App\Modules\Chatbot\Services\ChatbotAgentsClient;
use App\Modules\Chatbot\Services\ToolRegistry;
use App\Modules\Chatbot\Support\OwnerStockSource;
use App\Modules\Procurement\Middleware\RequireAccessCode;
use App\Modules\Procurement\Support\ActingUser;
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
        // ONE shared bucket for now: ActingUser is the single user configured in .env,
        // so everybody using this backend counts against the same limit. It protects the
        // AI quota; it is not per person. It becomes per person only once individual
        // login exists. The address fallback cannot be reached on /message today, because
        // the required acting-user check runs (and returns 403) before this limiter.
        RateLimiter::for('chatbot', function (Request $request) {
            $user = app(ActingUser::class);

            return Limit::perMinute((int) config('chatbot.rate_limit_per_minute', 20))
                ->by($user->isConfigured() ? 'chatbot:'.$user->id() : 'chatbot-ip:'.$request->ip());
        });

        // Same gate and acting-user resolution as Procurement (aliased in ProcurementServiceProvider).
        Route::prefix('api/chatbot')
            ->middleware([RequireAccessCode::class, 'api', 'procurement.acting-user'])
            ->name('chatbot.')
            ->group(__DIR__.'/routes.php');
    }
}
