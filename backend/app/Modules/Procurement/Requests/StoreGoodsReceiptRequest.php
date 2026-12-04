<?php

namespace App\Modules\Procurement\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** POST /api/procurement/purchase-orders/{id}/receipts: goods receipt + delivery review for one line. */
class StoreGoodsReceiptRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'po_line_id' => ['required', 'uuid'],
            'quantity_received' => ['required', 'numeric', 'gt:0', 'max:1000000'],      // goods_receipts_quantity_received_check
            'quantity_accepted' => ['nullable', 'numeric', 'min:0', 'lte:quantity_received'],
            'condition' => ['required', Rule::in(['good', 'partially_damaged', 'damaged'])], // goods_receipts_condition_check
            'damaged_qty' => ['nullable', 'numeric', 'min:0', 'lte:quantity_received'],     // goods_receipts_damaged_qty_check
            'wrong_brand' => ['nullable', 'boolean'],
            'rating' => ['nullable', 'integer', 'between:1,5'],                             // goods_receipts_rating_check
            'review_comments' => ['nullable', 'string', 'max:2000'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /** The same rules as ReceiptService, shown at the field. */
    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            $damaged = (float) $this->input('damaged_qty');
            if ($this->input('condition') !== 'good' && $damaged <= 0) {
                $v->errors()->add('damaged_qty', 'Enter how many are damaged.');
            } elseif (round((float) $this->input('quantity_accepted') + $damaged - (float) $this->input('quantity_received'), 4) > 0) {
                $v->errors()->add('quantity_accepted', 'Accepted and damaged together are more than received.');
            }
        }];
    }

    public function attributes(): array
    {
        return ['po_line_id' => 'line', 'damaged_qty' => 'damaged quantity'];
    }
}
