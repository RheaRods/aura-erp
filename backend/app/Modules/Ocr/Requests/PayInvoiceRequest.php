<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

class PayInvoiceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'method' => ['required', 'string', 'in:Bank transfer,UPI,Cheque,Cash'],
            'reference' => ['nullable', 'string', 'max:100'],
            'paid_on' => ['nullable', 'date'],
        ];
    }
}