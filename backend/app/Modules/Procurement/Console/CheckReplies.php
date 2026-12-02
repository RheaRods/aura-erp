<?php

namespace App\Modules\Procurement\Console;

use App\Modules\Procurement\Services\ReplyMonitor;
use App\Modules\Procurement\Support\ActingUser;
use Illuminate\Console\Command;

/** Every 5 minutes through `php artisan schedule:work`, if PROCUREMENT_AUTOMATION=true. */
class CheckReplies extends Command
{
    protected $signature = 'procurement:check-replies {--dry-run : Only list what would happen}';

    protected $description = 'Remind suppliers halfway, and move to the next one when the reply time is up';

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        if (! $dryRun && ! config('procurement.automation')) {
            $this->warn('Automatic steps are off (PROCUREMENT_AUTOMATION). Use --dry-run to see what is due.');

            return self::SUCCESS;
        }

        // Logged as "Automatic", not as the staff member from .env.
        $this->laravel->instance(ActingUser::class, ActingUser::system());
        $rows = $this->laravel->make(ReplyMonitor::class)->run($dryRun);
        $rows ? $this->table(['PO', 'Action', 'Result'], $rows) : $this->info('Nothing is due.');

        return self::SUCCESS;
    }
}
