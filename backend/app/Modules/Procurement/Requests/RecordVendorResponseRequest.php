<?php

namespace App\Modules\Procurement\Requests;

use App\Modules\Procurement\Models\VendorResponse;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /api/procurement/purchase-orders/{id}/responses: record a supplier reply. */
class RecordVendorResponseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'intent' => ['required', Rule::in(VendorResponse::INTENTS)],
            'channel' => ['nullable', Rule::in(VendorResponse::CHANNELS)],
            'ai_classification_id' => ['nullable', 'uuid'],
            'notes' => ['nullable', 'string', 'max:4000'],
            'counter_price' => ['required_if:intent,counter', 'nullable', 'numeric', 'gt:0', 'max:10000000'],
            'counter_qty' => ['required_if:intent,partial', 'nullable', 'numeric', 'gt:0', 'max:1000000'],
        ];
    }

    public function attributes(): array
    {
        return ['counter_price' => 'counter price', 'counter_qty' => 'available quantity'];
    }
}
