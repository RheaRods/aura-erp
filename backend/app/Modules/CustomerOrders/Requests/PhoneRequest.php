<?php

namespace App\Modules\CustomerOrders\Requests;

/** POST /api/customer/auth/request-otp: {"phone": "9876543210"} */
class PhoneRequest extends ApiFormRequest
{
    /** 10 digits, starting 6 to 9: an Indian mobile number without +91, as the contract says. */
    public const PHONE = '/^[6-9]\d{9}$/';

    public function rules(): array
    {
        return ['phone' => ['required', 'string', 'regex:'.self::PHONE]];
    }

    public function messages(): array
    {
        return ['phone.*' => 'Enter a 10-digit mobile number.'];
    }
}
