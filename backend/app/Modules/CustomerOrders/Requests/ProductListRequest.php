<?php

namespace App\Modules\CustomerOrders\Requests;

use App\Modules\CustomerOrders\Support\ApiError;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/** ?search=&category=&page= for GET /api/customer/products */
class ProductListRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // RequireCustomer has already checked the token
    }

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

    protected function failedValidation(Validator $validator): void
    {
        $field = (string) array_key_first($validator->errors()->messages());

        throw new HttpResponseException(ApiError::field($field, $validator->errors()->first($field)));
    }
}
