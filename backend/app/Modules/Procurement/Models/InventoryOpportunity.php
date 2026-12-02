<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;

/**
 * inventory_opportunities: Tanvi's ideas for products we have never stocked
 * (product_name only, no product_id). READ-ONLY here.
 */
class InventoryOpportunity extends Model
{
    use ReadOnlyModel;

    protected $table = 'inventory_opportunities';
    protected $primaryKey = 'opportunity_id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false;

    protected $casts = [
        'opportunity_id' => 'integer',
        'insights_id' => 'integer',
        'recommendation_qty' => 'integer',
        'estimated_demand_increase' => 'float',
        'created_at' => 'datetime',
    ];
}
