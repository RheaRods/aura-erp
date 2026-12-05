<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** One more promise from the supplier, for example a revised date. */
class AddCommitmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kind' => ['required', 'string', 'in:replacement,collection,remaining_delivery'],
            'quantity' => ['required', 'numeric', 'min:0.001'],
            'promised_date' => ['nullable', 'date_format:Y-m-d'],
            'remarks' => ['nullable', 'string', 'max:500'],
            'recorded_by' => ['nullable', 'string', 'max:120'],
        ];
    }
}