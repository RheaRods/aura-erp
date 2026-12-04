<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\PoDispatchAttempt;
use App\Modules\Procurement\Support\BusinessHours;
use App\Modules\Procurement\Support\ProcurementException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Throwable;

/**
 * Reply deadlines: a reminder halfway, and the next supplier when time is up.
 * Only in business hours, only for orders emailed from here (a phone order may
 * have been answered by phone), and never once any reply has been recorded.
 */
class ReplyMonitor
{
    public function __construct(private readonly PurchaseOrderService $orders) {}

    /** @return array<int, array{po: string, action: string, result: string}> */
    public function run(bool $dryRun = false, ?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now();
        if (! (new BusinessHours)->isOpen($now)) {
            return [];
        }

        $done = [];
        foreach ($this->waiting() as $attempt) {
            $action = self::due($attempt, $attempt->purchaseOrder->request?->priority ?? 'medium', $now);
            if (! $action) {
                continue;
            }
            $result = 'would run';
            if (! $dryRun) {
                try {
                    $action === 'timeout' ? $this->orders->timeOutAutomatically($attempt) : $this->orders->remind($attempt);
                    $result = 'done';
                } catch (Throwable $e) { // one bad order must not stop the others
                    $e instanceof ProcurementException || report($e);
                    $result = $e instanceof ProcurementException ? $e->getMessage() : 'failed, see the log';
                }
            }
            $done[] = ['po' => $attempt->purchaseOrder->po_number, 'action' => $action, 'result' => $result];
        }

        return $done;
    }

    /** 'timeout', 'reminder' or null. */
    public static function due(PoDispatchAttempt $attempt, string $priority, CarbonImmutable $now): ?string
    {
        if (! $attempt->sent_at || ! $attempt->deadline_at) {
            return null;
        }
        if ($now->gte($attempt->deadline_at)) {
            return 'timeout';
        }
        $hours = (float) (config("procurement.reply_timeout_hours.{$priority}") ?? 3);
        $halfway = (new BusinessHours)->addHours(CarbonImmutable::instance($attempt->sent_at), $hours / 2);

        return ! $attempt->reminder_sent_at && $now->gte($halfway) ? 'reminder' : null;
    }

    private function waiting(): Collection
    {
        $attempts = PoDispatchAttempt::query()
            ->with('purchaseOrder.request')
            ->where('outcome', 'pending')
            ->whereHas('purchaseOrder', fn ($q) => $q->where('status', 'sent')->whereDoesntHave('vendorResponses'))
            ->orderBy('deadline_at')
            ->get();
        $emailed = AuditLog::emailedAttemptIds($attempts->pluck('po_id'));

        return $attempts->filter(fn ($a) => in_array($a->id, $emailed, true))->values();
    }
}
