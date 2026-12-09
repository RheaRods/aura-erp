<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Models\VendorQuote;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Support\Facades\DB;

/**
 * Asking several suppliers for their price BEFORE ordering. Nothing is ordered here.
 *
 * The price to pay (after discount) goes to vendor_quotes, which Vendor Ranking
 * already uses. There is no table for the rest (who was asked, discount,
 * delivery day, note), so that lives in audit_log and is read back from there.
 */
class PriceRequestService
{
    public const WAITING = 'waiting';
    public const ANSWERED = 'answered';
    public const DECLINED = 'declined';

    private const ACTIONS = ['PRICE_ASKED', 'PRICE_RECEIVED', 'PRICE_DECLINED'];

    public function __construct(
        private readonly ApprovalRules $rules,
        private readonly RequestService $requests,
        private readonly SupplierMailer $mailer,
        private readonly AuditLogger $audit,
    ) {}

    /**
     * Everyone who was asked for this request, with their latest answer.
     *
     * @return array<int, array> by supplier id
     */
    public static function answers(string $requestId): array
    {
        $rows = AuditLog::query()->where('entity_type', 'procurement_request')->where('entity_id', $requestId)
            ->whereIn('action', self::ACTIONS)->orderBy('created_at')->orderBy('id')->get(['id', 'action', 'new_values', 'created_at']);

        $empty = ['unit_price' => null, 'discount_pct' => null, 'net_price' => null, 'delivery_date' => null, 'note' => null, 'replied_at' => null];
        $out = [];
        foreach ($rows as $row) {
            $v = $row->new_values;
            $id = (int) $v['supplier_id'];
            if ($row->action === 'PRICE_ASKED') {
                $out[$id] = ['supplier_id' => $id, 'supplier' => $v['supplier'], 'status' => self::WAITING, 'asked_at' => $row->created_at, 'reply_by' => $v['reply_by']] + $empty;
            } elseif (isset($out[$id])) {
                $out[$id] = [
                    'status' => $row->action === 'PRICE_RECEIVED' ? self::ANSWERED : self::DECLINED,
                    'replied_at' => $row->created_at,
                ] + array_intersect_key($v, $empty) + $out[$id];
            }
        }

        return $out;
    }

    /** The earliest day this supplier said they can deliver, if they sent a price. */
    public static function offeredDelivery(string $requestId, int $supplierId): ?string
    {
        return self::answers($requestId)[$supplierId]['delivery_date'] ?? null;
    }

    /**
     * Email each supplier their own link. One failed email doesn't stop the others.
     *
     * @param  int[]  $supplierIds
     * @return array{sent: string[], failed: array<int, array{supplier: string, message: string}>}
     */
    public function ask(ProcurementRequest $request, array $supplierIds, string $replyBy, ?string $note): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');

        $sent = [];
        $failed = [];
        foreach (Supplier::query()->whereIn('supplier_id', $supplierIds)->orderBy('name')->get() as $supplier) {
            try {
                DB::transaction(function () use ($request, $supplier, $replyBy, $note) {
                    $locked = $this->lockOpen($request->id);
                    if (in_array($supplier->supplier_id, $this->requests->excludedSupplierIds($locked), true)) {
                        throw new ProcurementException('Already said no to this order, or didn\'t answer in time.');
                    }
                    if ((self::answers($locked->id)[$supplier->supplier_id]['status'] ?? null) === self::ANSWERED) {
                        throw new ProcurementException('Already sent a price.');
                    }
                    // Logged first: if the email fails, this is undone too.
                    $this->audit->log('PRICE_ASKED', 'procurement_request', $locked->id, null, [
                        'supplier_id' => $supplier->supplier_id,
                        'supplier' => $supplier->name,
                        'reply_by' => $replyBy,
                        'message' => $note,
                        'mode' => $this->mailer->delivery($supplier->email)['mode'],
                    ]);
                    $this->mailer->sendPriceRequest($locked->load('product'), $supplier, $replyBy, $note);
                });
                $sent[] = $supplier->name;
            } catch (ProcurementException $e) {
                $failed[] = ['supplier' => $supplier->name, 'message' => $e->getMessage()];
            }
        }
        if (! $sent) {
            throw new ProcurementException($failed ? "Nobody was asked. {$failed[0]['supplier']}: {$failed[0]['message']}" : 'Nobody was asked: these suppliers no longer exist.');
        }

        return ['sent' => $sent, 'failed' => $failed];
    }

    /** The supplier sent (or changed) their price through the link. */
    public function priceReceived(string $requestId, int $supplierId, float $unitPrice, float $discountPct, string $deliveryDate, ?string $note): void
    {
        $this->reply($requestId, $supplierId, 'PRICE_RECEIVED', [
            'unit_price' => round($unitPrice, 2),
            'discount_pct' => round($discountPct, 2),
            'net_price' => self::net($unitPrice, $discountPct),
            'delivery_date' => $deliveryDate,
            'note' => $note,
        ]);
    }

    /** The supplier said through the link that they can't supply it. */
    public function priceDeclined(string $requestId, int $supplierId, ?string $note): void
    {
        $this->reply($requestId, $supplierId, 'PRICE_DECLINED',
            ['unit_price' => null, 'discount_pct' => null, 'net_price' => null, 'delivery_date' => null, 'note' => $note]);
    }

    public static function net(float $unitPrice, float $discountPct): float
    {
        return round($unitPrice * (1 - $discountPct / 100), 2);
    }

    private function reply(string $requestId, int $supplierId, string $action, array $values): void
    {
        DB::transaction(function () use ($requestId, $supplierId, $action, $values) {
            $request = $this->lockOpen($requestId);
            $asked = self::answers($request->id)[$supplierId] ?? null;
            if (! $asked) {
                throw new ProcurementException('This supplier was not asked for a price.');
            }
            if (array_intersect_key($asked, $values) == $values && $asked['status'] !== self::WAITING) {
                return; // the same answer again (a double click)
            }

            $quote = VendorQuote::query()->where('request_id', $request->id)->where('supplier_id', $supplierId);
            if ($values['net_price'] === null) {
                $quote->delete();
            } elseif ($old = $quote->first()) {
                $old->update(['quoted_price' => $values['net_price'], 'quoted_at' => now()]);
            } else {
                VendorQuote::create(['request_id' => $request->id, 'supplier_id' => $supplierId, 'quoted_price' => $values['net_price'], 'quoted_at' => now()]);
            }

            $this->audit->log($action, 'procurement_request', $request->id, $asked['net_price'] === null ? null : ['net_price' => $asked['net_price']],
                ['supplier_id' => $supplierId, 'supplier' => $asked['supplier'], 'decided_by' => 'supplier'] + $values);
        });
    }

    private function lockOpen(string $requestId): ProcurementRequest
    {
        $request = ProcurementRequest::query()->lockForUpdate()->findOrFail($requestId);
        if ($request->status !== 'pending') {
            throw new ProcurementException("Request {$request->request_number} is {$request->status}, so prices can't be asked or sent any more.");
        }

        return $request;
    }
}
