<?php

namespace App\Modules\CustomerOrders\Requests;

use App\Modules\CustomerOrders\Support\ApiError;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * A wrong field gets the contract's 422: {"error": "invalid", "message", "details": {"field"}}.
 * Only the first wrong field is reported, so the app shows one message under one box.
 */
abstract class ApiFormRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // the route's middleware has already decided who may call it
    }

    protected function failedValidation(Validator $validator): void
    {
        $field = (string) array_key_first($validator->errors()->messages());

        throw new HttpResponseException(ApiError::field($field, $validator->errors()->first($field)));
    }
}
