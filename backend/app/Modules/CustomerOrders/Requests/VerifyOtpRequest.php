<?php

namespace App\Modules\CustomerOrders\Requests;

/** POST /api/customer/auth/verify-otp: {"phone", "otp", "device_name"} */
class VerifyOtpRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'phone' => ['required', 'string', 'regex:'.PhoneRequest::PHONE],
            'otp' => ['required', 'string', 'regex:/^\d{6}$/'],
            'device_name' => ['sometimes', 'nullable', 'string', 'max:100'],
        ];
    }

    public function messages(): array
    {
        return [
            'phone.*' => 'Enter a 10-digit mobile number.',
            'otp.*' => 'Enter the 6-digit code.',
            'device_name.*' => 'Something went wrong. Try again.',
        ];
    }
}
