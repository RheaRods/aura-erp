<?php

namespace App\Modules\CustomerOrders\Requests;

/** PATCH /api/customer/me: {"name"?, "address"?}. The phone number cannot be changed here. */
class UpdateProfileRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        foreach (['name', 'address'] as $key) {
            if (is_string($this->input($key))) {
                $this->merge([$key => trim(preg_replace('/\s+/u', ' ', $this->input($key)))]);
            }
        }
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'min:2', 'max:80'],
            'address' => ['sometimes', 'required', 'string', 'min:5', 'max:300'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Enter your name.',
            'name.min' => 'Enter your name.',
            'name.max' => 'Use 80 letters or fewer.',
            'name.string' => 'Enter your name.',
            'address.required' => 'Enter the address to deliver to.',
            'address.min' => 'Enter the full address to deliver to.',
            'address.max' => 'Use 300 letters or fewer.',
            'address.string' => 'Enter the address to deliver to.',
        ];
    }
}
