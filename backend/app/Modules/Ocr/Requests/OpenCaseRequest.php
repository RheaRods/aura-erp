<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** Opens a case for one PO line. The quantities are read from the database again, never taken from here. */
class OpenCaseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kind' => ['required', 'string', 'in:damaged,short'],
            'po_line_id' => ['required', 'uuid'],
            'invoice_id' => ['nullable', 'integer'],
            'created_by' => ['nullable', 'string', 'max:120'],
        ];
    }
}