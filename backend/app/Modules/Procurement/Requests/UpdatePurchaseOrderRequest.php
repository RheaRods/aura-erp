<?php

namespace App\Modules\Procurement\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** PATCH /api/procurement/purchase-orders/{id}: edit an unsent PO. */
class UpdatePurchaseOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'expected_delivery' => ['sometimes', 'nullable', 'date', 'after_or_equal:today'],
            'lines' => ['sometimes', 'array', 'max:50'],
            'lines.*.id' => ['required', 'uuid', 'distinct'],
            'lines.*.quantity' => ['sometimes', 'numeric', 'gt:0', 'max:1000000'],          // po_lines_quantity_check
            'lines.*.unit_price' => ['sometimes', 'numeric', 'min:0', 'max:10000000'],      // po_lines_unit_price_check
        ];
    }
}
