<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** What happened to goods that were being held apart. */
class ClearBlockedRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'quantity' => ['required', 'numeric', 'min:0.001'],
            'status' => ['required', 'string', 'in:returned,scrapped,written_off'],
            'notes' => ['nullable', 'string', 'max:500'],
            'by' => ['nullable', 'string', 'max:120'],
        ];
    }
}