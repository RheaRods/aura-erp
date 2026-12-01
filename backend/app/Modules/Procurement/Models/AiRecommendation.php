<?php

namespace App\Modules\Procurement\Models;

use App\Modules\Procurement\Models\Concerns\ReadOnlyModel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** ai_recommendations: Tanvi's reorder recommendations. READ-ONLY here. */
class AiRecommendation extends Model
{
    use ReadOnlyModel;

    protected $table = 'ai_recommendations';
    protected $primaryKey = 'recommend_id';
    protected $keyType = 'int';
    public $incrementing = true;
    public $timestamps = false;

    protected $casts = [
        'recommend_id' => 'integer',
        'product_id' => 'integer',
        'recommend_qty' => 'integer',
        'original_payload_json' => 'array',
        'payload_json' => 'array',
        'edited' => 'boolean',
        'created_at' => 'datetime',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(ItemMaster::class, 'product_id', 'product_id');
    }
}
