<?php

namespace App\Modules\Procurement\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /api/procurement/responses/{id}/decision: accept / reject a counter-offer or partial qty. */
class ResponseDecisionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'decision' => ['required', Rule::in(['accept', 'reject'])],
            'comment' => ['required_if:decision,reject', 'nullable', 'string', 'min:3', 'max:1000'],
        ];
    }
}
