<?php

namespace App\Modules\Procurement\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** PUT /api/procurement/requests/{id}/shortlist: the manager's ranked top 3. */
class SaveShortlistRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'from_ai' => ['nullable', 'boolean'],
            'items' => ['required', 'array', 'min:1', 'max:3'],
            'items.*.supplier_id' => ['required', 'integer', 'distinct', Rule::exists('suppliers', 'supplier_id')],
            'items.*.rank' => ['required', 'integer', 'min:1', 'max:3', 'distinct'],
            'items.*.notes' => ['nullable', 'string', 'max:500'],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0', 'max:10000000'],
        ];
    }

    public function attributes(): array
    {
        return ['items.*.supplier_id' => 'supplier', 'items.*.unit_price' => 'unit price'];
    }
}
