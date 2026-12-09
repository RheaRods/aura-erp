<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\DB;

/** Save, read, edit, re-check, reject and delete invoices (tables invoices + invoice_line_items). */
class InvoiceService
{
    public function __construct(
        private ThreeWayMatcher $matcher,
        private PoLineService $po,
        private DuplicateService $duplicates,
    ) {
    }

    /**
     * The payment status that goes with a match result.
     * processing = needs a check, pending = matched (not yet sent), awaiting_approval = with the owner, approved = owner said yes, paid, rejected.
     * Paid and rejected never change here. A bill that is with the owner or approved stays there only while the match is still clean.
     */
    private function paymentFor(string $matchStatus, ?string $current = null): string
    {
        if ($current === 'paid' || $current === 'rejected') {
            return $current;
        }
        if ($matchStatus !== 'matched') {
            return 'processing';
        }

        return in_array($current, ['awaiting_approval', 'approved'], true) ? $current : 'pending';
    }

    private function num(mixed $v): ?float
    {
        return ($v === null || $v === '') ? null : (float) $v;
    }

    // ------------------------------------------------------------------ save

    /** Saves a scanned and reviewed bill and runs the 3-way match here, on the server. Returns the saved invoice. */
    public function save(array $data): array
    {
        $supplierId = (int) $data['supplier_id'];
        if (! DB::table('suppliers')->where('supplier_id', $supplierId)->exists()) {
            throw new OcrException('That supplier does not exist.');
        }
        $bill = trim((string) ($data['bill_number'] ?? ''));
        if (empty($data['allow_duplicate']) && $this->duplicates->lookup($bill, $data['header']['invoice_date'] ?? null, $supplierId)) {
            throw new OcrException('This bill number is already saved for this supplier.', 409, ['duplicate' => true]);
        }

        $poId = $data['purchase_order_id'] ?? null;
        $items = array_map(fn ($i) => [
            'item_name' => (string) ($i['item_name'] ?? ''),
            'hsn_code' => $i['hsn_code'] ?? null,
            'unit' => $i['unit'] ?? null,
            'gst_rate' => $this->num($i['gst_rate'] ?? null),
            'quantity' => $this->num($i['quantity'] ?? null),
            'rate' => $this->num($i['rate'] ?? null),
            'amount' => $this->num($i['amount'] ?? null),
            'confidence' => (float) ($i['confidence'] ?? 0),
            'needs_review' => (bool) ($i['needs_review'] ?? false),
            'auto_fixed' => (bool) ($i['auto_fixed'] ?? false),
            'fix_note' => $i['fix_note'] ?? null,
            'po_line_id' => $i['po_line_id'] ?? null,
        ], $data['items']);

        $lines = [];
        if ($poId) {
            if (! DB::table('purchase_orders')->where('id', $poId)->where('supplier_id', $supplierId)->exists()) {
                throw new OcrException('That purchase order does not belong to this supplier.');
            }
            $lines = $this->po->lines($poId);
            $rows = $this->matcher->compareAll($items, $lines, true);
        } else {
            $rows = array_map(fn () => $this->matcher->emptyRow(), $items);
        }
        $status = $this->matcher->invoiceStatus($rows, (bool) $poId, (bool) array_filter($items, fn ($i) => $i['needs_review']));
        $productByLine = [];
        foreach ($lines as $l) {
            $productByLine[$l['id']] = $l['product_id'];
        }

        // totals are worked out here, not trusted from the browser
        $h = $data['header'] ?? [];
        $total = round(array_sum(array_map(fn ($i) => $i['amount'] ?? 0, $items)), 2);
        $grand = $this->num($h['grand_total'] ?? null);
        $expected = $grand === null ? null : $grand - ($this->num($h['tax_total'] ?? null) ?? 0) + ($this->num($h['discount_total'] ?? null) ?? 0);
        $now = now()->toDateTimeString();

        $invoiceId = DB::transaction(function () use ($data, $supplierId, $poId, $bill, $h, $total, $expected, $status, $rows, $items, $productByLine, $now) {
            $id = DB::table('invoices')->insertGetId([
                'supplier_id' => $supplierId,
                'purchase_order_id' => $poId ?: null,
                'invoice_number' => $bill !== '' ? $bill : null,
                'invoice_date' => $h['invoice_date'] ?? null,
                'file_path' => $data['file_name'] ?? null,
                'ocr_status' => 'validated',
                'total_amount' => $total,
                'uploaded_at' => $now,
                'validated_at' => $now,
                'po_number_on_bill' => $h['po_number'] ?? null,
                'due_date' => $h['due_date'] ?? null,
                'supplier_gstin' => $h['supplier_gstin'] ?? null,
                'payment_mode' => $h['payment_mode'] ?? null,
                'subtotal' => $this->num($h['subtotal'] ?? null),
                'discount_total' => $this->num($h['discount_total'] ?? null),
                'tax_total' => $this->num($h['tax_total'] ?? null),
                'grand_total' => $this->num($h['grand_total'] ?? null),
                'totals_verified' => $expected !== null && abs($total - $expected) <= 1,
                'match_status' => $status,
                'matched_at' => $status === 'not_matched' ? null : $now,
                'match_note' => $this->matcher->problemNote($rows),
                'payment_status' => $this->paymentFor($status),
            ] + $this->detailColumns($h, $data), 'invoice_id');

            $lineRows = [];
            foreach ($items as $i => $it) {
                $lineRows[] = [
                    'invoice_id' => $id,
                    // product_id comes from the matched PO line (po_lines.product_id -> item_master)
                    'product_id' => $it['po_line_id'] ? ($productByLine[$it['po_line_id']] ?? null) : null,
                    'quantity' => $it['quantity'] ?? 0,
                    'unit_cost' => $it['rate'],
                    'is_validated' => ! $it['needs_review'],
                    'item_name' => $it['item_name'],
                    'hsn_code' => $it['hsn_code'],
                    'unit' => $it['unit'],
                    'gst_rate' => $it['gst_rate'],
                    'line_number' => $i + 1,
                    'amount' => $it['amount'],
                    'confidence' => $it['confidence'],
                    'needs_review' => $it['needs_review'],
                    'auto_fixed' => $it['auto_fixed'],
                    'fix_note' => $it['fix_note'],
                    'po_line_id' => $it['po_line_id'] ?: null,
                    'po_quantity' => $rows[$i]['po_quantity'],
                    'received_quantity' => $rows[$i]['received_quantity'],
                    'po_rate' => $rows[$i]['po_rate'],
                    'match_status' => $rows[$i]['status'],
                    'match_note' => $rows[$i]['note'] ?? $rows[$i]['progress'],
                ];
            }
            DB::table('invoice_line_items')->insert($lineRows);   // inside the transaction: an invoice never stays without its rows

            return $id;
        });

        return $this->find($invoiceId);
    }

    // ------------------------------------------------------------------ read

    /** All saved invoices (newest first) shaped like the screens expect, or just one ($onlyId). */
    public function all(?int $onlyId = null): array
    {
        $invoices = DB::table('invoices as i')
            ->leftJoin('suppliers as s', 's.supplier_id', '=', 'i.supplier_id')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'i.purchase_order_id')
            ->when($onlyId !== null, fn ($q) => $q->where('i.invoice_id', $onlyId))
            ->orderByDesc('i.uploaded_at')
            ->get(['i.*', 's.name as supplier_name', 'p.po_number as linked_po_number']);

        $itemsByInvoice = DB::table('invoice_line_items')
            ->whereIn('invoice_id', $invoices->pluck('invoice_id')->all() ?: [0])
            ->orderBy('line_number')->orderBy('line_id')
            ->get()->groupBy('invoice_id');

        return $invoices->map(function ($r) use ($itemsByInvoice) {
            return [
                'id' => (string) $r->invoice_id,
                'supplier_id' => $r->supplier_id === null ? null : (int) $r->supplier_id,
                'purchase_order_id' => $r->purchase_order_id,
                'supplier' => $r->supplier_name ?? 'Unknown supplier',
                'bill_number' => $r->invoice_number ?? '',
                'total_amount' => (float) ($r->total_amount ?? 0),
                'status' => $r->payment_status ?? 'processing',
                'source_filename' => $r->file_path ?? '',
                'created_at' => $r->uploaded_at,
                'invoice_date' => $r->invoice_date,
                'due_date' => $r->due_date,
                'po_number' => $r->linked_po_number ?? $r->po_number_on_bill,
                'match_status' => $r->match_status,
                'match_note' => $r->match_note,
                'payment_status' => $r->payment_status,
                'sent_for_approval_at' => $r->sent_for_approval_at ?? null,
                'approved_at' => $r->approved_at ?? null,
                'approved_by' => $r->approved_by ?? null,
                'paid_at' => $r->paid_at ?? null,
                'payment_method' => $r->payment_method ?? null,
                'payment_reference' => $r->payment_reference ?? null,
                'details' => $this->detailsOf($r),
                'invoice_items' => ($itemsByInvoice[$r->invoice_id] ?? collect())->map(fn ($l) => [
                    'id' => (string) $l->line_id,
                    'item_name' => $l->item_name ?? '',
                    'hsn_code' => $l->hsn_code,
                    'unit' => $l->unit ?? null,
                    'gst_rate' => ($l->gst_rate ?? null) === null ? null : (float) $l->gst_rate,
                    'quantity' => $l->quantity === null ? null : (float) $l->quantity,
                    'rate' => $l->unit_cost === null ? null : (float) $l->unit_cost,
                    'amount' => $l->amount === null ? null : (float) $l->amount,
                    'confidence' => (float) ($l->confidence ?? 0),
                    'needs_review' => (bool) ($l->needs_review ?? false),
                    'auto_fixed' => (bool) ($l->auto_fixed ?? false),
                    'fix_note' => $l->fix_note,
                    'po_line_id' => $l->po_line_id,
                    'match_status' => $l->match_status,
                    'match_note' => $l->match_note,
                ])->values()->all(),
            ];
        })->values()->all();
    }

    /** The extra details read from the bill (supplier, Bill To / Ship To, taxes, bank ...) as columns of the invoice row. */
    private const DETAIL_TEXT = [
        'supplier_pan', 'supplier_address', 'supplier_phone', 'supplier_email', 'bill_to_name', 'bill_to_address',
        'bill_to_gstin', 'ship_to_name', 'ship_to_address', 'place_of_supply', 'payment_terms', 'bank_name',
        'bank_account_name', 'bank_account_no', 'bank_ifsc',
    ];

    private const DETAIL_NUMBER = ['cgst_total', 'sgst_total', 'igst_total', 'round_off'];

    private function detailColumns(array $h, array $data): array
    {
        $out = [
            'supplier_name_on_bill' => $this->text($data['supplier_name'] ?? null),
            'reader_name' => $this->text($data['reader_name'] ?? null),
        ];
        foreach (self::DETAIL_TEXT as $k) {
            $out[$k] = $this->text($h[$k] ?? null);
        }
        foreach (self::DETAIL_NUMBER as $k) {
            $out[$k] = $this->num($h[$k] ?? null);
        }

        return $out;
    }

    /** Same details, shaped for the screen. Empty ones are left out. */
    private function detailsOf(object $r): array
    {
        $out = ['supplier_gstin' => $r->supplier_gstin ?? null, 'payment_mode' => $r->payment_mode ?? null,
            'supplier_name_on_bill' => $r->supplier_name_on_bill ?? null, 'reader_name' => $r->reader_name ?? null,
            'subtotal' => $r->subtotal === null ? null : (float) $r->subtotal,
            'discount_total' => $r->discount_total === null ? null : (float) $r->discount_total,
            'tax_total' => $r->tax_total === null ? null : (float) $r->tax_total,
            'grand_total' => $r->grand_total === null ? null : (float) $r->grand_total];
        foreach (self::DETAIL_TEXT as $k) {
            $out[$k] = $r->{$k} ?? null;
        }
        foreach (self::DETAIL_NUMBER as $k) {
            $out[$k] = ($r->{$k} ?? null) === null ? null : (float) $r->{$k};
        }

        return array_filter($out, fn ($v) => $v !== null && $v !== '');
    }

    private function text(mixed $v): ?string
    {
        $v = is_string($v) ? trim($v) : null;

        return $v === '' ? null : $v;
    }

    public function find(int $id): array
    {
        $one = $this->all($id)[0] ?? null;
        if (! $one) {
            throw new OcrException('That invoice was not found.', 404);
        }

        return $one;
    }

    // ------------------------------------------------------------------ edit

    /** Saves the corrected values of the rows (and the new total). The match is NOT re-run here, see recheck(). */
    public function update(int $id, array $items): array
    {
        $current = $this->find($id);
        if (in_array($current['payment_status'], ['awaiting_approval', 'approved', 'paid'], true)) {
            throw new OcrException('This bill is already with the owner, approved or paid, so its rows can no longer be changed.');
        }
        DB::transaction(function () use ($id, $items) {
            $total = 0.0;
            foreach ($items as $it) {
                $amount = $this->num($it['amount'] ?? null);
                $total += $amount ?? 0;
                DB::table('invoice_line_items')->where('invoice_id', $id)->where('line_id', (int) $it['id'])->update([
                    'item_name' => (string) ($it['item_name'] ?? ''),
                    'hsn_code' => ($it['hsn_code'] ?? '') !== '' ? $it['hsn_code'] : null,
                    'quantity' => $this->num($it['quantity'] ?? null) ?? 0,
                    'unit_cost' => $this->num($it['rate'] ?? null),
                    'amount' => $amount,
                    'needs_review' => (bool) ($it['needs_review'] ?? false),
                    'is_validated' => ! (bool) ($it['needs_review'] ?? false),
                ]);
            }
            DB::table('invoices')->where('invoice_id', $id)->update(['total_amount' => round($total, 2)]);
        });

        return $this->find($id);
    }

    /**
     * Runs the 3-way match again for a SAVED invoice with the goods receipts and earlier invoices as they are NOW
     * (goods received after the bill was saved, or rows corrected). Bill values are not touched.
     */
    public function recheck(int $id): array
    {
        $invoice = DB::table('invoices')->where('invoice_id', $id)->first();
        if (! $invoice) {
            throw new OcrException('That invoice was not found.', 404);
        }
        if (! $invoice->purchase_order_id) {
            throw new OcrException('This invoice is not linked to a purchase order, so there is nothing to match.');
        }

        $stored = DB::table('invoice_line_items')->where('invoice_id', $id)->orderBy('line_number')->orderBy('line_id')->get();
        $items = $stored->map(fn ($l) => [
            'quantity' => $l->quantity === null ? null : (float) $l->quantity,
            'rate' => $l->unit_cost === null ? null : (float) $l->unit_cost,
            'po_line_id' => $l->po_line_id,
            'needs_review' => (bool) $l->needs_review,
        ])->all();

        $lines = $this->po->lines($invoice->purchase_order_id, $id);
        $byId = [];
        foreach ($lines as $l) {
            $byId[$l['id']] = $l;
        }
        $rows = $this->matcher->compareAll($items, $lines, true);
        $status = $this->matcher->invoiceStatus($rows, true, (bool) array_filter($items, fn ($i) => $i['needs_review']));

        DB::transaction(function () use ($id, $invoice, $stored, $rows, $byId, $status) {
            foreach ($stored as $i => $l) {
                DB::table('invoice_line_items')->where('line_id', $l->line_id)->update([
                    'product_id' => $l->po_line_id ? ($byId[$l->po_line_id]['product_id'] ?? null) : null,
                    'po_quantity' => $rows[$i]['po_quantity'],
                    'received_quantity' => $rows[$i]['received_quantity'],
                    'po_rate' => $rows[$i]['po_rate'],
                    'match_status' => $rows[$i]['status'],
                    'match_note' => $rows[$i]['note'] ?? $rows[$i]['progress'],
                ]);
            }
            $payment = $this->paymentFor($status, $invoice->payment_status);
            $update = [
                'match_status' => $status,
                'matched_at' => now()->toDateTimeString(),
                'payment_status' => $payment,
            ];
            if ($payment === 'processing' || $payment === 'pending') {   // the match no longer holds: the approval trail starts again
                $update += ['sent_for_approval_at' => null, 'approved_at' => null, 'approved_by' => null];
            }
            if ($invoice->payment_status !== 'rejected') {   // keep the rejection reason
                $update['match_note'] = $this->matcher->problemNote($rows);
            }
            DB::table('invoices')->where('invoice_id', $id)->update($update);
        });

        return $this->find($id);
    }

    // ------------------------------------------------------------------ reject / delete

    /** Rejects a saved invoice (wrong goods, wrong price, not ours...). The reason is kept in match_note. A paid invoice cannot be rejected. */
    public function reject(int $id, string $reason): array
    {
        $invoice = DB::table('invoices')->where('invoice_id', $id)->first();
        if (! $invoice) {
            throw new OcrException('That invoice was not found.', 404);
        }
        if ($invoice->payment_status === 'paid') {
            throw new OcrException('A paid invoice cannot be rejected.');
        }
        DB::table('invoices')->where('invoice_id', $id)->update([
            'payment_status' => 'rejected',
            'match_note' => 'Rejected: '.trim($reason),
            'sent_for_approval_at' => null, 'approved_at' => null, 'approved_by' => null,
        ]);

        return $this->find($id);
    }

    /** Takes a rejection back: pending if the match was clean, otherwise processing; the reason is cleared. */
    public function reopen(int $id): array
    {
        $invoice = DB::table('invoices')->where('invoice_id', $id)->first();
        if (! $invoice) {
            throw new OcrException('That invoice was not found.', 404);
        }
        if ($invoice->payment_status !== 'rejected') {
            throw new OcrException('Only a rejected invoice can be reopened.');
        }
        DB::table('invoices')->where('invoice_id', $id)->update([
            'payment_status' => $invoice->match_status === 'matched' ? 'pending' : 'processing',
            'match_note' => null,
        ]);

        return $this->find($id);
    }

    // ------------------------------------------------------------------ approval and payment

    private function forStep(int $id, string $from, string $message): object
    {
        $invoice = DB::table('invoices')->where('invoice_id', $id)->first();
        if (! $invoice) {
            throw new OcrException('That invoice was not found.', 404);
        }
        if ($invoice->payment_status !== $from) {
            throw new OcrException($message);
        }

        return $invoice;
    }

    /** The manager sends a fully matched bill to the owner. Only a clean 3-way match can be sent. */
    public function sendForApproval(int $id): array
    {
        $invoice = $this->forStep($id, 'pending', 'Only a matched bill that has not been sent yet can be sent for approval.');
        if ($invoice->match_status !== 'matched') {
            throw new OcrException('This bill does not match the purchase order and the goods received, so it cannot be sent for approval.');
        }
        DB::table('invoices')->where('invoice_id', $id)->update([
            'payment_status' => 'awaiting_approval',
            'sent_for_approval_at' => now()->toDateTimeString(),
        ]);

        return $this->find($id);
    }

    /** The owner approves. The payment step opens after this. */
    public function approve(int $id, ?string $by = null): array
    {
        $this->forStep($id, 'awaiting_approval', 'Only a bill that was sent for approval can be approved.');
        DB::table('invoices')->where('invoice_id', $id)->update([
            'payment_status' => 'approved',
            'approved_at' => now()->toDateTimeString(),
            'approved_by' => $by !== null && trim($by) !== '' ? trim($by) : null,
        ]);

        return $this->find($id);
    }

    /**
     * Records the payment of an approved bill (method, reference, date).
     * When stock_on_payment is on, the goods on the bill are added to the stock ledger in the SAME transaction:
     * either the bill is paid and the stock is added, or nothing changes.
     */
    public function pay(int $id, string $method, ?string $reference, ?string $paidOn): array
    {
        $this->forStep($id, 'approved', 'Only an approved bill can be marked as paid.');
        $stock = [];
        try {
            DB::transaction(function () use ($id, $method, $reference, $paidOn, &$stock) {
                DB::table('invoices')->where('invoice_id', $id)->update([
                    'payment_status' => 'paid',
                    'paid_at' => $paidOn ?: now()->toDateTimeString(),
                    'payment_method' => $method,
                    'payment_reference' => $reference !== null && trim($reference) !== '' ? trim($reference) : null,
                ]);
                if (config('ocr.stock_on_payment')) {
                    $stock = $this->addStock($id);
                }
            });
        } catch (OcrException $e) {
            throw $e;
        } catch (\Throwable $e) {
            report($e);
            throw new OcrException('The payment was not saved because the stock could not be updated. Nothing was changed. Please tell the person who looks after the database.');
        }

        return $this->find($id) + ['stock_updated' => $stock];
    }

    /**
     * Adds what was billed (and matched with the goods received) to the stock ledger: one RESTOCK row per item.
     *  - A product that already exists in item_master (the PO line points to it): only stock is added.
     *  - A product from a "new_item" request that is not in item_master yet: it is added to item_master first, then its stock.
     * Items that cannot be tied to a product are skipped.
     *
     * @return array<int, array{item: string, qty: int, stock: int, new_product: bool}>
     */
    private function addStock(int $invoiceId): array
    {
        $inv = DB::table('invoices')->where('invoice_id', $invoiceId)->first();
        $po = $inv->purchase_order_id ? DB::table('purchase_orders')->where('id', $inv->purchase_order_id)->first() : null;
        $request = $po && $po->procurement_request_id ? DB::table('procurement_requests')->where('id', $po->procurement_request_id)->first() : null;
        $rows = DB::table('invoice_line_items as li')
            ->leftJoin('po_lines as pl', 'pl.id', '=', 'li.po_line_id')
            ->where('li.invoice_id', $invoiceId)
            ->get(['li.item_name', 'li.quantity', 'li.batch_number', 'li.po_line_id', DB::raw('coalesce(pl.product_id, li.product_id) as product_id')]);

        $done = [];
        foreach ($rows as $r) {
            $product = (float) $r->quantity > 0 ? $this->productFor($r, $request) : null;
            if ($product === null) {
                continue;   // not on the PO or not tied to a product: nothing to add
            }
            [$productId, $isNew] = $product;
            $qty = (int) round((float) $r->quantity);
            $last = DB::table('stock_ledger')->where('product_id', $productId)->orderByDesc('ledger_id')->lockForUpdate()->value('current_stock');
            $now = (int) ($last ?? 0) + $qty;
            DB::table('stock_ledger')->insert([
                'product_id' => $productId,
                'transaction_type' => 'RESTOCK',
                'qty' => $qty,
                'current_stock' => $now,
                'batch_number' => $r->batch_number ?: null,
                'transaction_date' => now()->toDateTimeString(),
                'reference_id' => $invoiceId,
                'remarks' => 'Supplier bill '.($inv->invoice_number ?? '').' paid'.($po ? ' (PO '.$po->po_number.')' : ''),
            ]);
            $done[] = ['item' => (string) $r->item_name, 'qty' => $qty, 'stock' => $now, 'new_product' => $isNew];
        }

        return $done;
    }

    /** [product_id, isNew] for a bill row, or null. Creates the item_master row only for a "new_item" request. */
    private function productFor(object $row, ?object $request): ?array
    {
        if ($row->product_id !== null) {
            return [(int) $row->product_id, false];
        }
        if (! $request || $request->request_type !== 'new_item' || ! $row->po_line_id) {
            return null;
        }
        $name = trim((string) ($request->product_name ?: $row->item_name));
        if ($name === '') {
            return null;
        }
        $found = DB::table('item_master')->whereRaw('lower(product_name) = ?', [mb_strtolower($name)])->value('product_id');
        if ($found) {
            return [(int) $found, false];   // it was added in the meantime: just add stock
        }
        // The status word is copied from the most common one already used in item_master, so we never invent one.
        $status = DB::table('item_master')->whereNotNull('status')->groupBy('status')->orderByRaw('count(*) desc')->value('status');
        $base = 'GOA-'.strtoupper(trim((string) preg_replace('/[^A-Za-z0-9]+/', '-', $name), '-'));
        $sku = $base;
        for ($n = 2; DB::table('item_master')->where('sku', $sku)->exists(); $n++) {
            $sku = $base.'-'.$n;
        }
        $id = DB::table('item_master')->insertGetId([
            'sku' => $sku,
            'product_name' => $name,
            'category' => $request->category ?: null,
            'brand' => $request->brand ?: null,
            'unit_of_measure' => $request->unit_of_measure ?: null,
            'status' => $status,
            'created_at' => now()->toDateTimeString(),
        ], 'product_id');

        return [(int) $id, true];
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id) {
            DB::table('invoice_line_items')->where('invoice_id', $id)->delete();
            DB::table('invoices')->where('invoice_id', $id)->delete();
        });
    }
}