<?php

namespace App\Modules\Procurement\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * Approve / reject with a comment. The comment is required when rejecting
 * (route name ends in ".reject").
 */
class DecisionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $rejecting = str_ends_with((string) $this->route()?->getName(), '.reject');

        return [
            'comment' => [$rejecting ? 'required' : 'nullable', 'string', 'min:3', 'max:1000'],
        ];
    }
}
