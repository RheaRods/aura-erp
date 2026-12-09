<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** The credit note or refund, recorded by the owner. */
class SettleCaseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'settlement_type' => ['required', 'string', 'in:credit_note,refund,none'],
            'reference' => ['nullable', 'string', 'max:120', 'required_unless:settlement_type,none'],
            'amount' => ['nullable', 'numeric', 'min:0'],
            'recorded_by' => ['nullable', 'string', 'max:120'],
        ];
    }
}