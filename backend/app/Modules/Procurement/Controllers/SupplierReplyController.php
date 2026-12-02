<?php

namespace App\Modules\Procurement\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Procurement\Models\PoDispatchAttempt;
use App\Modules\Procurement\Services\PurchaseOrderService;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Public page behind the Confirm / Decline links in the order email. The signed
 * link is the supplier's only credential. Opening it changes nothing (mail
 * scanners open links too); the button on the page does.
 */
class SupplierReplyController extends Controller
{
    public function show(Request $request, string $attempt, string $intent): Response
    {
        return $this->page($request, $attempt, $intent);
    }

    public function store(Request $request, string $attempt, string $intent): Response
    {
        // The supplier acts here, not the staff member from .env.
        app()->instance(ActingUser::class, ActingUser::system());
        $note = $request->input('note');

        try {
            app(PurchaseOrderService::class)->supplierReplied(
                PoDispatchAttempt::query()->findOrFail($attempt),
                $intent,
                is_string($note) ? (mb_substr(trim($note), 0, 500) ?: null) : null,
            );
        } catch (ProcurementException) {
            // Answered or closed in the meantime: the page says so.
        }

        return $this->page($request, $attempt, $intent);
    }

    private function page(Request $request, string $attemptId, string $intent): Response
    {
        $attempt = PoDispatchAttempt::query()->with(['purchaseOrder.lines', 'purchaseOrder.supplier'])->findOrFail($attemptId);
        $po = $attempt->purchaseOrder;
        $state = match (true) {
            $attempt->outcome === 'confirmed' => 'confirmed',
            $attempt->outcome === 'declined' => 'declined',
            $attempt->outcome !== 'pending' || $po->status !== 'sent' => 'closed',
            $po->vendorResponses()->awaitingDecision()->exists() => 'review',
            default => 'open',
        };

        return response()
            ->view('procurement::supplier-reply', ['po' => $po, 'intent' => $intent, 'state' => $state, 'action' => $request->getRequestUri()])
            ->withHeaders([
                'Cache-Control' => 'no-store',
                'Referrer-Policy' => 'no-referrer', // the address contains the signature
                'X-Robots-Tag' => 'noindex',
                'X-Frame-Options' => 'DENY',
            ]);
    }
}
