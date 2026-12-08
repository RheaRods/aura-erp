<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateInvoiceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1', 'max:500'],
            'items.*.id' => ['required', 'integer'],
            'items.*.item_name' => ['nullable', 'string', 'max:255'],
            'items.*.hsn_code' => ['nullable', 'string', 'max:30'],
            'items.*.quantity' => ['nullable', 'numeric'],
            'items.*.rate' => ['nullable', 'numeric'],
            'items.*.amount' => ['nullable', 'numeric'],
            'items.*.needs_review' => ['nullable', 'boolean'],
        ];
    }
}
