<?php

namespace App\Modules\Procurement\Requests;

use App\Modules\Procurement\Models\Supplier;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/** POST and PATCH /api/procurement/suppliers: typed in by hand. Refuses what another supplier already has. */
class StoreSupplierRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** Lengths are those of the live `suppliers` columns. */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:255'],
            'phone' => ['nullable', 'required_without:email', 'string', 'max:20', 'regex:/^(?=(?:\D*\d){7,15}\D*$)\+?[\d\s()-]+$/'],
            'email' => ['nullable', 'email', 'max:255'],
            'city' => ['nullable', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => "Type the supplier's name.",
            'phone.required_without' => 'Type a phone number or an email.',
            'phone.regex' => "This doesn't look like a phone number.",
            'email.email' => "This doesn't look like an email address.",
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            $self = $this->route('supplier')?->supplier_id; // when editing
            $others = fn () => Supplier::query()->when($self, fn ($q) => $q->where('supplier_id', '!=', $self));
            $same = fn (string $column) => $others()
                ->whereRaw("lower(trim({$column})) = ?", [mb_strtolower((string) $this->input($column))])->value('name');

            if ($name = $same('name')) {
                $validator->errors()->add('name', "{$name} is already in your suppliers.");
            }
            if ($this->filled('email') && $name = $same('email')) {
                $validator->errors()->add('email', "{$name} already has this email.");
            }
            if ($this->filled('phone')) {
                // +91 98765 43210 and 9876543210 are the same number.
                $digits = fn (?string $phone) => substr(preg_replace('/\D/', '', (string) $phone), -10);
                $match = $others()->whereNotNull('phone')->get(['name', 'phone'])
                    ->first(fn (Supplier $s) => $digits($s->phone) === $digits($this->input('phone')));
                if ($match) {
                    $validator->errors()->add('phone', "{$match->name} already has this phone number.");
                }
            }
        }];
    }
}
