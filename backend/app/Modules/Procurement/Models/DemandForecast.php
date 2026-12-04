<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** demand_forecast: Tanvi's forecasts. READ-ONLY here. */
class DemandForecast extends Model
{
    use ReadOnlyModel;

    protected $table = 'demand_forecast';
    protected $primaryKey = 'forecast_id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false;

    protected $casts = [
        'forecast_id' => 'integer',
        'product_id' => 'integer',
        'forecast_date' => 'date:Y-m-d',
        'predicted_demand' => 'integer',
        'predicted_stockout_days' => 'integer',
        'recommend_reorder_qty' => 'integer',
        'confidence_score' => 'float',
        'created_at' => 'datetime',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(ItemMaster::class, 'product_id', 'product_id');
    }
}
