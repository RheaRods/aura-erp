<?php

namespace App\Modules\CustomerOrders\Requests;

/** POST /api/customer/orders/{id}/cancel: {"reason"?} */
class CancelOrderRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return ['reason' => ['sometimes', 'nullable', 'string', 'max:300']];
    }

    public function messages(): array
    {
        return ['reason.*' => 'Keep the reason to 300 letters or fewer.'];
    }
}
