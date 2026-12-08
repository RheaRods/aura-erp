<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Support\OrderRequests;
use Illuminate\Support\Facades\DB;

/**
 * Decision timeline of one request, oldest first: code score → AI flags → AI
 * pick → manager approval → PO → reply → delivery. Read from audit_log.
 */
class RequestTimeline
{
    private const TITLES = [
        'REQUEST_CREATED' => 'Request created',
        'CODE_SCORED' => 'Suppliers scored',
        'AI_FLAGS' => 'AI flagged the suppliers',
        'AI_PICK' => 'AI recommended a top 3',
        'AI_UNAVAILABLE' => 'AI unavailable – manual mode',
        'PRICE_ASKED' => 'Supplier asked for a price',
        'PRICE_RECEIVED' => 'Supplier sent a price',
        'PRICE_DECLINED' => "Supplier can't supply it",
        'SHORTLIST_SAVED' => 'Top 3 saved',
        'SHORTLIST_APPROVED' => 'Top 3 approved',
        'SHORTLIST_REJECTED' => 'Top 3 rejected',
        'PO_DRAFT_CREATED' => 'Purchase order drafted',
        'PO_LINE_ADDED' => 'Added to an order for the same supplier',
        'PO_FALLBACK_CREATED' => 'Next supplier: purchase order drafted',
        'PO_UPDATED' => 'Purchase order edited',
        'PO_APPROVED' => 'Purchase order approved',
        'PO_REJECTED' => 'Purchase order rejected',
        'AI_EMAIL_DRAFTED' => 'AI drafted the email',
        'PO_SENT' => 'Purchase order sent',
        'PO_REMINDER_SENT' => 'Reminder emailed to the supplier',
        'PO_EMAIL_FAILED' => 'Email to the next supplier failed',
        'AI_REPLY_CLASSIFIED' => "AI read the supplier's reply",
        'VENDOR_REPLIED' => 'Supplier replied',
        'SUPPLIER_ASKED' => 'Supplier asked to confirm by email',
        'REPLY_CHECKED' => 'Typed-in reply checked',
        'COUNTER_ACCEPTED' => "Supplier's offer accepted",
        'COUNTER_REJECTED' => "Supplier's offer rejected",
        'PO_DECLINED' => 'Supplier declined',
        'PO_TIMED_OUT' => 'No reply in time',
        'FALLBACK_AUTO_APPROVED' => 'Next supplier approved automatically',
        'FALLBACK_NEEDS_APPROVAL' => 'Next supplier needs approval',
        'REDISCOVERY_REQUIRED' => 'New top 3 needed',
        'DELIVERY_STATUS' => 'Delivery status changed',
        'GOODS_RECEIVED' => 'Goods received',
        'PO_REST_CANCELLED' => 'Rest of the order cancelled',
        'PO_NEVER_ARRIVED' => 'Order cancelled, it never arrived',
        'REQUEST_FULFILLED' => 'Request fulfilled',
        'ITEM_MASTER_ADDED' => 'Item added to the item master',
        'ITEM_MASTER_LINKED' => 'Item linked to the item master',
    ];

    /** Done by a rule in code, not decided by the person whose action set it off. */
    private const BY_CODE = ['CODE_SCORED', 'PO_DRAFT_CREATED', 'PO_LINE_ADDED', 'PO_FALLBACK_CREATED', 'FALLBACK_AUTO_APPROVED', 'FALLBACK_NEEDS_APPROVAL', 'REDISCOVERY_REQUIRED', 'REQUEST_FULFILLED', 'AI_UNAVAILABLE'];

    public function for(ProcurementRequest $request): array
    {
        $poIds = OrderRequests::whereCarries(PurchaseOrder::query(), $request->id)->pluck('purchase_orders.id');
        $receiptIds = $poIds->isEmpty() ? collect() : DB::table('goods_receipts')->whereIn('po_id', $poIds)->pluck('id');

        return DB::table('audit_log as a')
            ->leftJoin('user_profiles as u', 'u.id', '=', 'a.user_id')
            ->whereIn('a.entity_id', [$request->id, ...$poIds, ...$receiptIds])
            ->whereIn('a.action', array_keys(self::TITLES))
            ->orderByDesc('a.created_at')->orderByDesc('a.id') // ids are time-ordered (uuid v7)
            ->limit(200)
            ->get(['a.id', 'a.action', 'a.new_values', 'a.created_at', 'u.full_name'])
            ->reverse()
            ->map(function ($a) {
                $v = json_decode((string) $a->new_values, true) ?: [];
                $by = match (true) {
                    ($v['decided_by'] ?? null) === 'ai' => 'ai',
                    in_array($a->action, self::BY_CODE, true) => 'code',
                    ($v['decided_by'] ?? null) === 'supplier' => 'person',
                    $a->full_name === null => 'code', // logged without a user: an automatic step
                    default => 'person',
                };

                return [
                    'id' => $a->id,
                    'at' => $a->created_at,
                    'action' => $a->action,
                    'by' => $by,
                    'actor' => match ($by) {
                        'ai' => $v['model'] ?? 'AI',
                        'code' => 'Automatic',
                        default => $a->full_name ?? 'Supplier, through the email link',
                    },
                    'title' => self::TITLES[$a->action],
                    'detail' => self::detail($a->action, $v),
                ];
            })
            ->values()->all();
    }

    private static function detail(string $action, array $v): ?string
    {
        $inr = fn ($x) => '₹'.number_format((float) $x, 2);
        $day = fn (string $d) => date('j M Y', strtotime($d));
        $list = fn (array $rows, callable $f) => implode(' · ', array_map($f, $rows));
        $join = fn (?string ...$parts) => implode(' · ', array_filter($parts)) ?: null;

        return match ($action) {
            'REQUEST_CREATED' => $join(($v['product_name'] ?? '').' × '.($v['quantity'] ?? ''), ($v['priority'] ?? '').' priority'),
            'CODE_SCORED' => $list($v['scores'], fn ($s) => "#{$s['rank']} {$s['name']} {$s['composite']}"),
            'AI_FLAGS' => $list($v['flags'], fn ($f) => "{$f['name']}: {$f['flag']}"),
            'AI_PICK' => $join($list($v['picks'], fn ($p) => "#{$p['rank']} {$p['name']}"), $v['difference_reason'] ? "Differs from the score order: {$v['difference_reason']}" : 'Same order as the scores'),
            'AI_UNAVAILABLE' => $v['reason'] ?? null,
            'PRICE_ASKED' => $join($v['supplier'], 'answer by '.$day($v['reply_by'])),
            'PRICE_RECEIVED' => $join($v['supplier'], $inr($v['net_price']).' per unit', $v['discount_pct'] > 0 ? "{$v['discount_pct']}% discount" : null, 'can deliver on '.$day($v['delivery_date'])),
            'PRICE_DECLINED' => $join($v['supplier'], $v['note'] ?? null),
            'SHORTLIST_SAVED' => $join($list($v['shortlist'] ?? [], fn ($s) => "#{$s['rank']} {$s['supplier']}"), match ($v['ai'] ?? null) {
                'unchanged' => 'AI top 3, unchanged', 'edited' => 'started from the AI top 3, then edited', default => 'picked by hand',
            }),
            'SHORTLIST_APPROVED' => $join(isset($v['approved_amount']) ? $inr($v['approved_amount']) : null, $v['comment'] ?? null),
            'PO_DRAFT_CREATED', 'PO_FALLBACK_CREATED' => $join($v['po_number'] ?? null, "rank #{$v['rank']}", $inr($v['total_amount'])),
            'PO_UPDATED' => $join($inr($v['total_amount'] ?? 0), ($v['needs_reapproval'] ?? false) ? 'needs approval again' : null),
            'PO_SENT' => $join(match ($v['delivery']['mode'] ?? null) {
                'live' => 'Emailed to the supplier', 'test' => 'Emailed to the test inbox', 'log' => 'Test: written to the log, not emailed', default => 'Sent outside the system',
            }, $v['email']['subject'] ?? null),
            'AI_EMAIL_DRAFTED' => $v['output']['subject'] ?? null,
            'AI_REPLY_CLASSIFIED' => $join(($v['output']['intent'] ?? '').' ('.round(($v['output']['confidence'] ?? 0) * 100).'% sure)', ($v['output']['needs_review'] ?? false) ? 'manager review' : null),
            'REPLY_CHECKED' => $join(match ($v['result'] ?? null) {
                'supplier' => 'the supplier pressed the same button', 'mismatch' => 'the supplier pressed the other button',
                'manager' => 'a manager checked it: right', default => 'it was wrong, waiting for the supplier again',
            }, $v['comment'] ?? null),
            'VENDOR_REPLIED' => $join($v['intent'] ?? null, ($v['needs_check'] ?? false) ? 'typed in by staff, not checked yet' : null, isset($v['counter_price']) ? $inr($v['counter_price']).' per unit' : null, isset($v['counter_qty']) ? "can supply {$v['counter_qty']}" : null, isset($v['new_delivery_date']) ? 'delivery on '.$day($v['new_delivery_date']) : null),
            'COUNTER_ACCEPTED' => $join(isset($v['proposed_delivery']) ? 'delivery moved to '.$day($v['expected_delivery']) : null, $inr($v['total_amount'] ?? 0), $v['comment'] ?? null),
            'FALLBACK_AUTO_APPROVED', 'FALLBACK_NEEDS_APPROVAL' => $join($v['to_po'] ?? null, $inr($v['total'] ?? 0)),
            'DELIVERY_STATUS' => str_replace('_', ' ', $v['status'] ?? ''),
            'GOODS_RECEIVED' => $join("{$v['quantity_received']} received", str_replace('_', ' ', $v['condition'] ?? '')),
            'PO_REST_CANCELLED', 'PO_NEVER_ARRIVED' => $join("{$v['missing_quantity']} did not come", $v['comment']),
            'ITEM_MASTER_ADDED', 'ITEM_MASTER_LINKED' => $join($v['product_name'] ?? null, $v['sku'] ?? null),
            default => $v['comment'] ?? $v['reason'] ?? null,
        };
    }
}
