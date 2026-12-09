<?php

namespace App\Modules\Ocr\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** What the supplier wrote back, as the manager read it in their own inbox. */
class RecordResponseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'response' => ['required', 'string', 'in:replace,collect,both,unable,refused,other'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'commitments' => ['nullable', 'array', 'max:4'],
            'commitments.*.kind' => ['required', 'string', 'in:replacement,collection,remaining_delivery'],
            'commitments.*.quantity' => ['required', 'numeric', 'min:0.001'],
            'commitments.*.promised_date' => ['nullable', 'date_format:Y-m-d'],
            'commitments.*.remarks' => ['nullable', 'string', 'max:500'],
            'recorded_by' => ['nullable', 'string', 'max:120'],
            // set when the manager worked from a reply AURA read out of the mailbox, so that reply can be
            // marked as dealt with once this is safely recorded
            'reply_id' => ['nullable', 'integer'],
        ];
    }
}