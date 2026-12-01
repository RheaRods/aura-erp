<?php

namespace App\Modules\Procurement\Requests;

use App\Modules\Procurement\Models\ProcurementRequest;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /api/procurement/requests (manual reorder signal). */
class StoreProcurementRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // role checks live in the service (ApprovalRules)
    }

    public function rules(): array
    {
        return [
            'product_id' => ['required', 'integer', Rule::exists('item_master', 'product_id')],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'priority' => ['required', Rule::in(ProcurementRequest::PRIORITIES)],
            'required_date' => ['required', 'date', 'after_or_equal:today'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'location' => ['nullable', 'string', 'max:120'],
            'title' => ['nullable', 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:2000'],
        ];
    }

    public function attributes(): array
    {
        return ['product_id' => 'product', 'required_date' => 'required date'];
    }
}
