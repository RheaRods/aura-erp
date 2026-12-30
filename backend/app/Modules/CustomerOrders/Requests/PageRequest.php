<?php

namespace App\Modules\CustomerOrders\Requests;

/** ?page= for lists */
class PageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return ['page' => ['sometimes', 'integer', 'min:1', 'max:1000']];
    }

    public function messages(): array
    {
        return ['page.*' => 'That page does not exist.'];
    }
}
