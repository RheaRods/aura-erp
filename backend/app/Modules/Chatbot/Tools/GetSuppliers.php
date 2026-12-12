<?php

namespace App\Modules\Chatbot\Tools;

use App\Modules\Chatbot\Contracts\ChatTool;
use App\Modules\Chatbot\Contracts\SuggestsActions;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Support\PurchaseOrderStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/**
 * READ-ONLY: suppliers and how they have performed.
 *
 * Uses the same models and the same group rules as the Suppliers page
 * (Procurement\Controllers\SupplierController), with its own SELECT-only query,
 * because that page keeps its reads inside the controller. Percentages and
 * averages are worked out here: the AI service never calculates.
 *
 * Sent to the AI service, and nothing else: name, city, rating, whether we have
 * ordered before, delivery counts and rates, last delivery date, and (for a
 * single supplier) the dates and delay of its last five deliveries.
 * NEVER sent: phone, email, address, coordinates, website, ids, prices.
 */
final class GetSuppliers implements ChatTool, SuggestsActions
{
    private const GROUPS = ['own', 'discovered', 'ordered'];

    /** Same meaning as SupplierController: a PO in one of these means we really bought from them. */
    private const ORDERED = [
        PurchaseOrderStatus::CONFIRMED, PurchaseOrderStatus::DISPATCHED,
        PurchaseOrderStatus::OUT_FOR_DELIVERY, PurchaseOrderStatus::DELIVERED, PurchaseOrderStatus::CLOSED,
    ];

    private const DEFAULT_LIMIT = 5;

    public function name(): string
    {
        return 'get_suppliers';
    }

    public function description(): string
    {
        return 'Look up suppliers: how many there are and, for each one, its city, rating, whether we have ordered from it before, '
            .'number of past deliveries, share delivered on time, share with quality issues, average delay in days and last delivery date. '
            .'Can filter by a name or city, or by group (own, discovered, ordered before). '
            .'For a single supplier it also lists its last five deliveries. Contact details are not available.';
    }

    public function parameters(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'search' => ['type' => 'string', 'description' => 'Part of a supplier name or city. Leave out to list all suppliers.'],
                'group' => ['type' => 'string', 'enum' => self::GROUPS, 'description' => 'own = our own suppliers; discovered = found by supplier discovery; ordered = we have bought from them before.'],
                'limit' => ['type' => 'integer', 'minimum' => 1, 'maximum' => 10, 'description' => 'How many suppliers to return (default 5).'],
            ],
        ];
    }

    public function rules(): array
    {
        return [
            'search' => ['nullable', 'string', 'max:100'],
            'group' => ['nullable', Rule::in(self::GROUPS)],
            'limit' => ['nullable', 'integer', 'between:1,10'],
        ];
    }

    public function run(array $args): array
    {
        $search = trim((string) ($args['search'] ?? ''));
        $group = $args['group'] ?? null;
        $limit = (int) ($args['limit'] ?? self::DEFAULT_LIMIT);

        $base = Supplier::query();
        if ($search !== '') {
            $term = '%'.addcslashes(mb_strtolower($search), '%_\\').'%';
            // lower() + LIKE ... ESCAPE works on both PostgreSQL and the SQLite used in tests (ILIKE does not).
            $base->where(fn (Builder $q) => $q
                ->whereRaw("lower(name) like ? escape '\\'", [$term])
                ->orWhereRaw("lower(city) like ? escape '\\'", [$term]));
        }

        $groups = ['all' => (clone $base)->count()];
        foreach (self::GROUPS as $g) {
            $groups[$g] = $this->inGroup(clone $base, $g)->count();
        }
        $total = $group !== null ? $groups[$group] : $groups['all'];

        $rows = ($group !== null ? $this->inGroup(clone $base, $group) : clone $base)
            ->select(['supplier_id', 'name', 'city', 'rating', 'is_previous_supplier'])
            ->withCount([
                'orderHistory as deliveries',
                'orderHistory as on_time_deliveries' => fn ($q) => $q->where('on_time', true),
                'orderHistory as quality_issue_deliveries' => fn ($q) => $q->where('quality_issue', true),
            ])
            ->withAvg('orderHistory as avg_delay', 'delay_days')
            ->withMax('orderHistory as last_delivery', 'actual_delivery_date')
            ->withExists(['purchaseOrders as has_order' => fn ($q) => $q->whereIn('status', self::ORDERED)])
            ->orderBy('name')->orderBy('supplier_id')
            ->limit($limit)
            ->get();

        $items = $rows->map(function (Supplier $s) {
            $n = (int) $s->deliveries;

            return [
                'name' => $s->name,
                'city' => $s->city,
                'rating' => $s->rating,
                'ordered_before' => (bool) ($s->is_previous_supplier || $n > 0 || $s->has_order),
                'deliveries' => $n,
                'on_time_pct' => $n > 0 ? (int) round(100 * $s->on_time_deliveries / $n) : null,
                'quality_issue_pct' => $n > 0 ? (int) round(100 * $s->quality_issue_deliveries / $n) : null,
                'avg_delay_days' => $s->avg_delay === null ? null : round((float) $s->avg_delay, 1),
                'last_delivery' => $s->last_delivery ? substr((string) $s->last_delivery, 0, 10) : null,
            ];
        })->all();

        $result = ['total' => $total, 'shown' => count($items), 'groups' => $groups, 'items' => $items];

        if ($total === 1 && count($items) === 1) {
            $result['detail'] = ['recent_deliveries' => $rows->first()->orderHistory()
                ->orderByDesc('order_date')->orderByDesc('history_id')->limit(5)
                ->get(['order_date', 'delay_days', 'on_time', 'quality_issue'])
                ->map(fn ($h) => [
                    'order_date' => $h->order_date?->format('Y-m-d'),
                    'delay_days' => $h->delay_days,
                    'on_time' => $h->on_time,
                    'quality_issue' => $h->quality_issue,
                ])->all()];
        }

        return $result;
    }

    /** Same three groups as the Suppliers page. */
    private function inGroup(Builder $query, string $group): Builder
    {
        return match ($group) {
            'own' => $query->where('source', '!=', 'discovered'),
            'discovered' => $query->where('source', 'discovered'),
            'ordered' => $query->where(fn ($q) => $q->where('is_previous_supplier', true)
                ->orWhereHas('orderHistory')
                ->orWhereHas('purchaseOrders', fn ($po) => $po->whereIn('status', self::ORDERED))),
        };
    }

    public function actions(array $args, array $data): array
    {
        return ['suppliers'];
    }
}
