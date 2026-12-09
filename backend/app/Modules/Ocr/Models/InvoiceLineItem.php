<?php

namespace App\Modules\Ocr\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Table `invoice_line_items` of the shared database (exact live names). */
class InvoiceLineItem extends Model
{
    protected $table = 'invoice_line_items';

    protected $primaryKey = 'line_id';

    public $timestamps = false;

    protected $guarded = [];

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class, 'invoice_id', 'invoice_id');
    }
}
