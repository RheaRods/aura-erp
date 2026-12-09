<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** The owner's decision, with the reason that is kept with the case. */
class OwnerDecisionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'decision' => ['required', 'string', 'in:close_balance,source_elsewhere,keep_waiting,pay_received,reject,other'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'decided_by' => ['nullable', 'string', 'max:120'],
        ];
    }
}