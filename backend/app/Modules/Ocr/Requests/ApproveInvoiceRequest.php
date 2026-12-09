<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ApproveInvoiceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;   // roles (owner only) come with the login work, see docs/ocr/INTEGRATION.md
    }

    public function rules(): array
    {
        return ['approved_by' => ['nullable', 'string', 'max:100']];
    }
}