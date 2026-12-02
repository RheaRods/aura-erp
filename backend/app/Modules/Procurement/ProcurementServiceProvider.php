<?php

namespace App\Modules\Procurement;

use App\Modules\Procurement\Middleware\ResolveActingUser;
use App\Modules\Procurement\Services\Agents\AgentsClient;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Console\Events\CommandStarting;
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
            ->middleware(['api', 'procurement.acting-user'])
            ->name('procurement.')
            ->group(__DIR__.'/routes.php');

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
