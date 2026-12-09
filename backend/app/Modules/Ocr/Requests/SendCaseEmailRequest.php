<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** The wording the manager approved, about to go to the supplier. */
class SendCaseEmailRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:8000'],
            'purpose' => ['nullable', 'string', 'in:enquiry,follow_up,cancellation,other'],
            'approved_by' => ['nullable', 'string', 'max:120'],
        ];
    }
}