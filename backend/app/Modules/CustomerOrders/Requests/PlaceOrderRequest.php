<?php

namespace App\Modules\CustomerOrders\Requests;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;

/**
 * POST /api/customer/orders, as the contract's "Placing an order".
 * The app never sends prices: anything like that in the body is ignored.
 */
class PlaceOrderRequest extends ApiFormRequest
{
    public const MAX_LINES = 30;

    public const MAX_EACH = 20;

    protected function prepareForValidation(): void
    {
        foreach (['contact_name', 'contact_phone', 'delivery_address', 'note'] as $key) {
            if (is_string($this->input($key))) {
                $tidy = trim(preg_replace('/\s+/u', ' ', $this->input($key)));
                $this->merge([$key => $tidy === '' ? null : $tidy]);
            }
        }
    }

    public function rules(): array
    {
        $delivery = $this->input('fulfilment_type') === 'delivery';

        return [
            'client_ref' => ['required', 'string', 'uuid'],
            'fulfilment_type' => ['required', 'string', Rule::in(['delivery', 'pickup'])],
            'payment_method' => ['required', 'string', Rule::in(['cod', 'pos_instore'])],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'contact_phone' => ['required', 'string', 'regex:'.PhoneRequest::PHONE],
            'delivery_address' => $delivery ? ['required', 'string', 'min:5', 'max:300'] : ['nullable', 'string', 'max:300'],
            'note' => ['nullable', 'string', 'max:300'],
            'items' => ['required', 'array', 'min:1', 'max:'.self::MAX_LINES],
            'items.*' => ['required', 'array'],
            'items.*.product_id' => ['required', 'integer', 'min:1', 'distinct'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:'.self::MAX_EACH],
        ];
    }

    public function messages(): array
    {
        return [
            'client_ref.*' => 'Something went wrong. Please try again.',
            'fulfilment_type.*' => 'Choose delivery or pickup.',
            'payment_method.*' => 'Choose how you will pay.',
            'contact_name.*' => 'Use 120 letters or fewer for the name.',
            'contact_phone.*' => 'Enter a 10-digit mobile number.',
            'delivery_address.required' => 'Add the address to deliver to.',
            'delivery_address.*' => 'Enter the full address to deliver to (up to 300 letters).',
            'note.*' => 'Keep the note to 300 letters or fewer.',
            'items.required' => 'Your cart is empty.',
            'items.min' => 'Your cart is empty.',
            'items.max' => 'An order can have up to 30 different products.',
            'items.*.product_id.distinct' => 'Each product can be in the order only once.',
            'items.*.quantity.min' => 'You can order 1 to 20 of each product.',
            'items.*.quantity.max' => 'You can order 1 to 20 of each product.',
            'items.*' => 'Something is wrong with your cart. Please check it.',
            'items.*.*' => 'Something is wrong with your cart. Please check it.',
        ];
    }

    /** Delivery pays cash on delivery; pickup pays at the store. Any other pairing is refused. */
    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            $pair = [$this->input('fulfilment_type'), $this->input('payment_method')];
            if ($pair !== ['delivery', 'cod'] && $pair !== ['pickup', 'pos_instore']) {
                $v->errors()->add('payment_method', 'Delivery is paid in cash on delivery, and pickup is paid at the store.');
            }
        }];
    }

    /** Every problem inside "items" is reported on the field "items", as the contract lists it. */
    protected function failedValidation(Validator $validator): void
    {
        $first = (string) array_key_first($validator->errors()->messages());
        if (str_starts_with($first, 'items.')) {
            $message = $validator->errors()->first($first);
            throw new \Illuminate\Http\Exceptions\HttpResponseException(
                \App\Modules\CustomerOrders\Support\ApiError::field('items', $message)
            );
        }

        parent::failedValidation($validator);
    }
}
