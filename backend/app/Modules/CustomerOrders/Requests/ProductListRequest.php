<?php

namespace App\Modules\CustomerOrders\Requests;

/** ?search=&category=&page= for GET /api/customer/products */
class ProductListRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'search' => ['sometimes', 'nullable', 'string', 'max:100'],
            'category' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return [
            'search.max' => 'Search for 100 letters or fewer.',
            'category.max' => 'That category is not known.',
            'page.*' => 'That page does not exist.',
        ];
    }
}
