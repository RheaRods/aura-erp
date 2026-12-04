<?php

namespace App\Modules\Procurement\Requests;

use App\Modules\Procurement\Models\ProcurementRequest;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * POST /api/procurement/requests.
 *  - reorder:  product_id from item_master
 *  - new_item: name, category, brand, unit (no item_master row yet)
 * Either may carry the forecast row it came from.
 */
class StoreProcurementRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // role checks live in the service (ApprovalRules)
    }

    protected function prepareForValidation(): void
    {
        $this->merge(['request_type' => $this->input('request_type') ?: 'reorder']);
    }

    public function rules(): array
    {
        $newItem = $this->input('request_type') === 'new_item';

        return [
            'request_type' => ['required', Rule::in(ProcurementRequest::TYPES)],

            'product_id' => $newItem
                ? ['prohibited']
                : ['required', 'integer', Rule::exists('item_master', 'product_id')],
            'product_name' => $newItem ? ['required', 'string', 'min:2', 'max:200'] : ['exclude'],
            'category' => $newItem ? ['required', 'string', 'max:100'] : ['exclude'],
            'brand' => $newItem ? ['nullable', 'string', 'max:100'] : ['exclude'],
            'unit_of_measure' => $newItem ? ['required', 'string', 'max:30'] : ['exclude'],

            'source_recommendation_id' => $newItem
                ? ['prohibited']
                : ['nullable', 'integer', Rule::exists('ai_recommendations', 'recommend_id')],
            // Forecast "opportunities" can be products we already stock: then it is a reorder.
            'source_opportunity_id' => ['nullable', 'integer', 'prohibits:source_recommendation_id', Rule::exists('inventory_opportunities', 'opportunity_id')],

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
        return ['product_id' => 'product', 'product_name' => 'item name', 'unit_of_measure' => 'unit', 'required_date' => 'required date'];
    }
}
