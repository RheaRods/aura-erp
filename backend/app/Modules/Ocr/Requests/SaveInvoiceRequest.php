<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

class SaveInvoiceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;   // who may upload is decided by the route middleware / a Policy later
    }

    public function rules(): array
    {
        return [
            'supplier_id' => ['required', 'integer'],
            'purchase_order_id' => ['nullable', 'uuid'],
            'bill_number' => ['nullable', 'string', 'max:100'],
            'file_name' => ['nullable', 'string', 'max:255'],
            'allow_duplicate' => ['nullable', 'boolean'],
            'supplier_name' => ['nullable', 'string', 'max:255'],
            'reader_name' => ['nullable', 'string', 'max:100'],
            'header' => ['nullable', 'array'],
            'header.invoice_date' => ['nullable', 'date'],
            'header.due_date' => ['nullable', 'date'],
            'header.po_number' => ['nullable', 'string', 'max:100'],
            'header.supplier_gstin' => ['nullable', 'string', 'max:30'],
            'header.payment_mode' => ['nullable', 'string', 'max:50'],
            'header.subtotal' => ['nullable', 'numeric'],
            'header.discount_total' => ['nullable', 'numeric'],
            'header.tax_total' => ['nullable', 'numeric'],
            'header.grand_total' => ['nullable', 'numeric'],
            // more details read from the bill (all optional)
            'header.supplier_pan' => ['nullable', 'string', 'max:20'],
            'header.supplier_phone' => ['nullable', 'string', 'max:60'],
            'header.supplier_email' => ['nullable', 'string', 'max:150'],
            'header.supplier_address' => ['nullable', 'string', 'max:500'],
            'header.bill_to_name' => ['nullable', 'string', 'max:255'],
            'header.bill_to_address' => ['nullable', 'string', 'max:500'],
            'header.bill_to_gstin' => ['nullable', 'string', 'max:30'],
            'header.ship_to_name' => ['nullable', 'string', 'max:255'],
            'header.ship_to_address' => ['nullable', 'string', 'max:500'],
            'header.place_of_supply' => ['nullable', 'string', 'max:100'],
            'header.payment_terms' => ['nullable', 'string', 'max:150'],
            'header.cgst_total' => ['nullable', 'numeric'],
            'header.sgst_total' => ['nullable', 'numeric'],
            'header.igst_total' => ['nullable', 'numeric'],
            'header.round_off' => ['nullable', 'numeric'],
            'header.bank_name' => ['nullable', 'string', 'max:150'],
            'header.bank_account_name' => ['nullable', 'string', 'max:150'],
            'header.bank_account_no' => ['nullable', 'string', 'max:50'],
            'header.bank_ifsc' => ['nullable', 'string', 'max:20'],
            'items' => ['required', 'array', 'min:1', 'max:500'],
            'items.*.item_name' => ['required', 'string', 'max:255'],
            'items.*.hsn_code' => ['nullable', 'string', 'max:30'],
            'items.*.unit' => ['nullable', 'string', 'max:30'],
            'items.*.gst_rate' => ['nullable', 'numeric'],
            'items.*.quantity' => ['nullable', 'numeric'],
            'items.*.rate' => ['nullable', 'numeric'],
            'items.*.amount' => ['nullable', 'numeric'],
            'items.*.confidence' => ['nullable', 'numeric'],
            'items.*.needs_review' => ['nullable', 'boolean'],
            'items.*.auto_fixed' => ['nullable', 'boolean'],
            'items.*.fix_note' => ['nullable', 'string'],
            'items.*.po_line_id' => ['nullable', 'uuid'],
        ];
    }
}