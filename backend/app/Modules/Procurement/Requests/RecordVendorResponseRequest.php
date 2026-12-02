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
            // Another date is an offer a manager decides on: 'counter' (with or without a price) or 'partial'.
            'new_delivery_date' => ['prohibited_unless:intent,counter,partial', 'nullable', 'date_format:Y-m-d', 'after_or_equal:today'],
            'ai_classification_id' => ['nullable', 'uuid'],
            'notes' => ['nullable', 'string', 'max:4000'],
            'counter_price' => [Rule::requiredIf(fn () => $this->input('intent') === 'counter' && ! $this->filled('new_delivery_date')), 'nullable', 'numeric', 'gt:0', 'max:10000000'],
            'counter_qty' => ['required_if:intent,partial', 'nullable', 'numeric', 'gt:0', 'max:1000000'],
        ];
    }

    public function messages(): array
    {
        return [
            'counter_price.required' => 'Enter their price, their delivery date, or both.',
            'new_delivery_date.prohibited_unless' => 'For another delivery date, choose "Counter-offer" or "Partial".',
        ];
    }

    public function attributes(): array
    {
        return ['counter_price' => 'counter price', 'counter_qty' => 'available quantity', 'new_delivery_date' => 'new delivery date'];
    }
}
