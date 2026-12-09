<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** What actually arrived or was collected. */
class FulfilCommitmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'quantity' => ['required', 'numeric', 'min:0'],
            'quantity_rejected' => ['nullable', 'numeric', 'min:0'],
            'happened_on' => ['nullable', 'date_format:Y-m-d'],
            'goods_receipt_id' => ['nullable', 'uuid'],
            'by' => ['nullable', 'string', 'max:120'],
        ];
    }
}