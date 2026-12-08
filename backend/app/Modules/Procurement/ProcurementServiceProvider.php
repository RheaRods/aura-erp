<?php

namespace App\Modules\Procurement;

use App\Modules\Procurement\Console\CheckReplies;
use App\Modules\Procurement\Controllers\SupplierPriceController;
use App\Modules\Procurement\Controllers\SupplierReplyController;
use App\Modules\Procurement\Middleware\RequireAccessCode;
use App\Modules\Procurement\Middleware\ResolveActingUser;
use App\Modules\Procurement\Services\Agents\AgentsClient;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class ProcurementServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/config.php', 'procurement');

        // Default for non-HTTP contexts (jobs, console). On HTTP requests the
        // ResolveActingUser middleware binds the instance first.
        $this->app->scoped(ActingUser::class, fn () => ActingUser::fromConfig());
        $this->app->singleton(AgentsClient::class, fn () => AgentsClient::fromConfig());
    }

    public function boot(Router $router): void
    {
        $router->aliasMiddleware('procurement.acting-user', ResolveActingUser::class);

        Route::prefix('api/procurement')
            ->middleware([RequireAccessCode::class, 'api', 'procurement.acting-user']) // code first: before any record is looked up
            ->name('procurement.')
            ->group(__DIR__.'/routes.php');

        // Public: opened by suppliers from the order email. The signature is the credential.
        Route::middleware(['throttle:30,1', 'signed:relative'])
            ->prefix('supplier-reply/{attempt}/{intent}')
            ->whereUuid('attempt')->whereIn('intent', ['confirm', 'decline'])
            ->name('procurement.supplier-reply.')
            ->group(function () {
                Route::get('/', [SupplierReplyController::class, 'show'])->name('show');
                Route::post('/', [SupplierReplyController::class, 'store'])->name('store');
            });
        // Same, for "Send your price". Under /supplier-reply, so vercel.json already sends it here.
        Route::middleware(['throttle:30,1', 'signed:relative'])
            ->prefix('supplier-reply/price/{procurementRequest}/{supplier}')
            ->whereUuid('procurementRequest')->whereNumber('supplier')
            ->name('procurement.supplier-price.')
            ->group(function () {
                Route::get('/', [SupplierPriceController::class, 'show'])->name('show');
                Route::post('/', [SupplierPriceController::class, 'store'])->name('store');
            });
        $this->loadViewsFrom(__DIR__.'/Views', 'procurement');

        if ($this->app->runningInConsole()) {
            $this->commands([CheckReplies::class]);
            $this->callAfterResolving(Schedule::class, function (Schedule $schedule) {
                $schedule->command(CheckReplies::class)->everyFiveMinutes()->withoutOverlapping(10)
                    ->when(fn () => config('procurement.automation'));
            });
        }

        // Module migrations are proposals for the shared Supabase DB. Never
        // run them against it; the DB owner applies schema changes.
        $this->loadMigrationsFrom(__DIR__.'/Database/migrations');

        $this->guardSharedDatabase();
    }

    /**
     * Refuse schema/seed commands against the shared pgsql database unless
     * PROCUREMENT_ALLOW_DB_SCHEMA_COMMANDS=true. Protects against an
     * accidental `php artisan migrate`, which would also run Laravel's default
     * migrations (users, cache, jobs) and collide with the teammates' tables.
     */
    private function guardSharedDatabase(): void
    {
        if (! $this->app->runningInConsole()) {
            return;
        }

        Event::listen(CommandStarting::class, function (CommandStarting $event) {
            $blocked = ['migrate', 'migrate:fresh', 'migrate:refresh', 'migrate:reset', 'migrate:rollback',
                'migrate:install', 'db:seed', 'db:wipe', 'schema:dump'];

            if (! in_array($event->command, $blocked, true)) {
                return;
            }

            // --pretend is NOT exempt: `migrate --pretend` can still create the
            // migrations table on a fresh database.
            $connection = $event->input->getParameterOption('--database') ?: config('database.default');
            $driver = config("database.connections.{$connection}.driver");

            if ($driver === 'pgsql' && ! config('procurement.allow_db_schema_commands')) {
                $event->output->writeln(
                    "<error> Refusing `{$event->command}` on the shared pgsql database (connection: {$connection}). </error>\n"
                    .'Schema changes are applied by the DB owner. Migration files are proposals (docs/migrations/P1_REVIEW.md).'
                );
                exit(1);
            }
        });
    }
}
