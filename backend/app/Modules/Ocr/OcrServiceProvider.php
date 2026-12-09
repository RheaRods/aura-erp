<?php

namespace App\Modules\Ocr;

use App\Modules\Ocr\Console\CheckSupplierReplies;
use App\Modules\Ocr\Listeners\PostStockOnGoodsReceipt;
use App\Modules\Ocr\Services\InvoiceService;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class OcrServiceProvider extends ServiceProvider
{
    /**
     * Procurement's goods receipt model, written as a string on purpose: this module never imports that
     * class, so it keeps working whether or not the Procurement module is present.
     */
    private const GOODS_RECEIPT = 'App\Modules\Procurement\Models\GoodsReceipt';

    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/config.php', 'ocr');
    }

    public function boot(): void
    {
        Route::prefix('api/ocr')
            ->middleware(array_merge(['api'], config('ocr.middleware', [])))
            ->name('ocr.')
            ->group(__DIR__.'/routes.php');


        // Module migrations are proposals for the shared Supabase DB. Never run them against it;
        // the DB owner applies schema changes (see docs/db/).
        $this->loadMigrationsFrom(__DIR__.'/Database/migrations');

        $this->postStockWhenGoodsAreReceived();
        $this->recheckBillsWhenGoodsAreReceived();

        // php artisan ocr:check-replies - reads the mailbox and files supplier replies. Registered only
        // for the console, so it costs a web request nothing.
        if ($this->app->runningInConsole()) {
            $this->commands([CheckSupplierReplies::class]);
            $this->scheduleReplyChecks();
        }
    }

    /**
     * Checks the mailbox every two minutes without anybody asking.
     *
     * This needs something to drive it: `php artisan schedule:work` in a terminal while developing, or
     * Task Scheduler / cron running `php artisan schedule:run` every minute on a real server. The
     * Deliveries screen also checks on its own timer while it is open, so a manager watching the screen
     * sees replies without either of those - but only this keeps working when nobody is logged in.
     *
     * withoutOverlapping stops a slow mailbox from stacking up checks on top of each other.
     */
    private function scheduleReplyChecks(): void
    {
        if (! config('ocr.imap_enabled')) {
            return;
        }
        $this->app->booted(function () {
            $schedule = $this->app->make(Schedule::class);
            $schedule->command('ocr:check-replies')
                ->everyTwoMinutes()
                ->withoutOverlapping(10)
                ->runInBackground();
        });
    }

    /**
     * Stock follows the goods, not the bill. When Procurement saves a goods receipt, the accepted units
     * are posted to stock_ledger and the damaged ones held in blocked_stock. Listening for the model's own
     * "created" event does this without editing any file in the Procurement module. It does nothing at all
     * until STOCK_POST_ON_RECEIPT is true.
     *
     * The closure is what makes this safe to add. The event fires inside Procurement's transaction, so
     * anything thrown from a listener would travel back into receiving and fail the delivery. A missing
     * listener file, a typo in the folder name or a container error would all throw here, before the
     * listener's own guards could run. Catching it at the registration point means the worst case is a
     * line in the log and stock not posted, never a goods receipt that refuses to save.
     */
    /**
     * A bill is matched when it is saved. If the goods are counted after that, the bill would keep saying
     * "nothing received". So when Procurement saves a goods receipt, every bill on that order is matched
     * again (InvoiceService::recheck, the same as the Re-check button). It runs after the receipt is
     * committed, and a failure only logs: it can never stop a delivery from saving. Paid and rejected
     * bills keep their payment status (recheck leaves them).
     */
    private function recheckBillsWhenGoodsAreReceived(): void
    {
        Event::listen('eloquent.created: '.self::GOODS_RECEIPT, function ($receipt): void {
            $poId = $receipt->po_id ?? null;
            if (! $poId) {
                return;
            }
            DB::afterCommit(function () use ($poId): void {
                try {
                    $bills = DB::table('invoices')->where('purchase_order_id', $poId)->pluck('invoice_id');
                    foreach ($bills as $id) {
                        app(InvoiceService::class)->recheck((int) $id);
                    }
                } catch (\Throwable $e) {
                    Log::error('[ocr] bills were not re-checked after goods were received on PO '.$poId.': '.$e->getMessage());
                }
            });
        });
    }

    private function postStockWhenGoodsAreReceived(): void
    {
        Event::listen('eloquent.created: '.self::GOODS_RECEIPT, function ($receipt): void {
            try {
                app(PostStockOnGoodsReceipt::class)->handle($receipt);
            } catch (\Throwable $e) {
                Log::error('[stock] goods-receipt listener could not run: '.$e->getMessage());
            }
        });
    }
}