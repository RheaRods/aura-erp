<?php

namespace App\Modules\Ocr\Controllers;

use App\Modules\Ocr\Requests\ApproveInvoiceRequest;
use App\Modules\Ocr\Requests\PayInvoiceRequest;
use App\Modules\Ocr\Requests\RejectInvoiceRequest;
use App\Modules\Ocr\Requests\SaveInvoiceRequest;
use App\Modules\Ocr\Requests\UpdateInvoiceRequest;
use App\Modules\Ocr\Services\DuplicateService;
use App\Modules\Ocr\Services\InvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

/** Thin controller: checks the input, asks InvoiceService, returns JSON. The rules live in Services/. */
class InvoiceController extends Controller
{
    public function __construct(private InvoiceService $invoices)
    {
    }

    public function index(): JsonResponse
    {
        return response()->json($this->invoices->all());
    }

    /** ?bill_number=INV-1&bill_date=2026-11-24[&supplier_id=3]  ->  saved bills with the same number (same financial year). */
    public function lookup(Request $request, DuplicateService $duplicates): JsonResponse
    {
        $q = $request->validate([
            'bill_number' => ['required', 'string', 'max:100'],
            'bill_date' => ['nullable', 'string', 'max:30'],
            'supplier_id' => ['nullable', 'integer'],
        ]);

        return response()->json($duplicates->lookup(
            $q['bill_number'],
            $q['bill_date'] ?? null,
            isset($q['supplier_id']) ? (int) $q['supplier_id'] : null,
        ));
    }

    public function store(SaveInvoiceRequest $request): JsonResponse
    {
        return response()->json($this->invoices->save($request->validated()), 201);
    }

    public function update(UpdateInvoiceRequest $request, int $invoice): JsonResponse
    {
        return response()->json($this->invoices->update($invoice, $request->validated()['items']));
    }

    public function recheck(int $invoice): JsonResponse
    {
        return response()->json($this->invoices->recheck($invoice));
    }

    public function reject(RejectInvoiceRequest $request, int $invoice): JsonResponse
    {
        return response()->json($this->invoices->reject($invoice, $request->validated()['reason']));
    }

    public function reopen(int $invoice): JsonResponse
    {
        return response()->json($this->invoices->reopen($invoice));
    }

    public function sendForApproval(int $invoice): JsonResponse
    {
        return response()->json($this->invoices->sendForApproval($invoice));
    }

    public function approve(ApproveInvoiceRequest $request, int $invoice): JsonResponse
    {
        return response()->json($this->invoices->approve($invoice, $request->validated()['approved_by'] ?? null));
    }

    public function pay(PayInvoiceRequest $request, int $invoice): JsonResponse
    {
        $v = $request->validated();

        return response()->json($this->invoices->pay($invoice, $v['method'], $v['reference'] ?? null, $v['paid_on'] ?? null));
    }

    public function destroy(int $invoice): JsonResponse
    {
        $this->invoices->delete($invoice);

        return response()->json(['deleted' => true]);
    }
}