<?php

namespace App\Modules\Ocr\Controllers;

use App\Modules\Ocr\Services\DeliverySummaryService;
use App\Modules\Ocr\Services\PoLineService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

/** Read-only lists the screens need: suppliers, a supplier's POs, the lines of a PO. */
class LookupController extends Controller
{
    public function __construct(private PoLineService $po, private DeliverySummaryService $summary)
    {
    }

    /** Numbers for the cards on the Invoices screen: damaged, not received yet, supplier returns pending. */
    public function deliverySummary(): JsonResponse
    {
        return response()->json($this->summary->get());
    }

    public function suppliers(): JsonResponse
    {
        return response()->json($this->po->suppliers());
    }

    public function purchaseOrders(int $supplier): JsonResponse
    {
        return response()->json($this->po->purchaseOrders($supplier));
    }

    /** ?exclude_invoice=12 leaves invoice 12 out of "already billed" (used when invoice 12 is re-checked). */
    public function poLines(Request $request, string $po): JsonResponse
    {
        $exclude = $request->query('exclude_invoice');

        return response()->json($this->po->lines($po, $exclude === null ? null : (int) $exclude));
    }
}