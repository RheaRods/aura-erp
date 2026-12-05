<?php

namespace App\Modules\Ocr\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Table `invoices` of the shared database (exact live names). Columns are added only by the DB owner (docs/migrations/invoice_apply.sql). */
class Invoice extends Model
{
    protected $table = 'invoices';

    protected $primaryKey = 'invoice_id';

    public $timestamps = false;

    protected $guarded = [];

    public function lines(): HasMany
    {
        return $this->hasMany(InvoiceLineItem::class, 'invoice_id', 'invoice_id');
    }
}
