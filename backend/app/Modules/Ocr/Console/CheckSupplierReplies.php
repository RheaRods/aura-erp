<?php

namespace App\Modules\Ocr\Console;

use App\Modules\Ocr\Services\SupplierReplyMonitor;
use Illuminate\Console\Command;
use Throwable;

/**
 * Reads the shop's mailbox and files any new supplier replies against their cases.
 *
 * Run it by hand while testing, or on a schedule so a reply is picked up even when nobody thinks to look.
 * Replies are filed as suggestions; a manager still confirms each one, so running this often is harmless.
 */
class CheckSupplierReplies extends Command
{
    protected $signature = 'ocr:check-replies
                            {--days= : how many days back to look, 1 to 90}
                            {--dry-run : report what would be filed, write nothing}
                            {--show : list every message in the mailbox and what the matcher makes of it}';

    protected $description = 'Read the mailbox and file supplier replies against their delivery cases';

    public function handle(SupplierReplyMonitor $monitor): int
    {
        if (! $monitor->enabled()) {
            $this->warn('Reading the mailbox is switched off. Set OCR_IMAP_ENABLED=true and the OCR_IMAP_* '
                .'settings in .env, then run php artisan config:clear.');

            return self::SUCCESS;        // not a failure: it is simply not set up yet
        }

        $dry = (bool) $this->option('dry-run');
        $days = $this->option('days') === null ? null : (int) $this->option('days');

        if ($this->option('show')) {
            $this->info('What is in the mailbox, and what the matcher makes of it:');
            $rows = $monitor->describe($days);
            if ($rows === []) {
                $this->warn('The mailbox is empty for that period. Try --days=30.');

                return self::SUCCESS;
            }
            $this->table(['Date', 'From', 'Subject', 'Threaded', 'Reference in text', 'Verdict'], $rows);

            return self::SUCCESS;
        }

        $this->info($dry ? 'Checking the mailbox (nothing will be written)...' : 'Checking the mailbox...');

        try {
            $r = $monitor->check($days, $dry);
        } catch (Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->table(['Messages read', 'Belong to a case', 'New replies filed'],
            [[$r['checked'], $r['matched'], $r['added']]]);

        foreach ($r['skipped'] as $s) {
            $this->warn($s);
        }

        if ($r['added'] === 0) {
            $this->line($r['matched'] > 0
                ? 'Nothing new. Everything that belongs to a case had already been read in.'
                : 'No supplier replies found in that period.');
            if (! empty($r['why'])) {
                $this->newLine();
                $this->warn($r['why']);
            }
        } elseif (! $dry) {
            $this->info($r['added'].' reply(ies) filed. Open the case in Deliveries to check and record them.');
        }

        return self::SUCCESS;
    }
}