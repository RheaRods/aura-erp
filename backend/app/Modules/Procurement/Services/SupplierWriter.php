<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Support\Facades\DB;

/**
 * The only place in Procurement that writes to suppliers (the discovery
 * module's table): add one by hand, correct the contact details, or delete one
 * that was never used. Every change is logged. The Supplier model stays
 * read-only.
 *
 * source is 'existing' for the ones added here and never changes afterwards, so
 * they don't mix with the 'discovered' ones that the discovery module finds.
 */
final class SupplierWriter
{
    private const FIELDS = ['name', 'phone', 'email', 'city', 'address'];

    /** Every table with a foreign key to suppliers => what to call it. */
    private const USED_IN = [
        'purchase_orders' => 'orders',
        'supplier_order_history' => 'past orders',
        'invoices' => 'bills',
        'inventory_batches' => 'stock',
        'supplier_products' => 'a product list',
        'procurement_shortlists' => 'a top 3',
        'procurement_requests' => 'requests',
        'vendor_quotes' => 'quotes',
        'vendor_ai_scores' => 'AI scores',
        'po_dispatch_attempts' => 'sent orders',
        'vendor_responses' => 'replies',
        'vendor_discovery_candidates' => 'a web search result',
    ];

    public function __construct(private readonly AuditLogger $audit, private readonly ApprovalRules $rules) {}

    /** @param array{name: string, phone?: ?string, email?: ?string, city?: ?string, address?: ?string} $data */
    public function insertByHand(array $data): Supplier
    {
        return DB::transaction(function () use ($data) {
            $row = self::fields($data) + ['source' => 'existing', 'is_previous_supplier' => false];
            $id = (int) DB::table('suppliers')->insertGetId($row, 'supplier_id');
            $this->log('SUPPLIER_ADDED', $id, null, ['supplier' => $row['name'], 'source' => 'existing']);

            return Supplier::query()->findOrFail($id);
        });
    }

    /** Orders are emailed to the address here, so only a manager may change it. */
    public function update(Supplier $supplier, array $data): void
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        DB::transaction(function () use ($supplier, $data) {
            $old = (array) DB::table('suppliers')->where('supplier_id', $supplier->supplier_id)->lockForUpdate()->first(self::FIELDS);
            if (! $old) {
                throw new ProcurementException('This supplier was already deleted.', 404);
            }
            $changed = array_diff_assoc(self::fields($data), $old);
            if (! $changed) {
                return;
            }
            // The place on the map belongs to the old city. No distance is better than a wrong one.
            $moved = array_key_exists('city', $changed) ? ['latitude' => null, 'longitude' => null] : [];

            DB::table('suppliers')->where('supplier_id', $supplier->supplier_id)->update($changed + $moved);
            $this->log('SUPPLIER_UPDATED', $supplier->supplier_id, array_intersect_key($old, $changed), ['supplier' => $data['name']] + $changed);
        });
    }

    /** Only one that nothing refers to: old orders and bills must keep their supplier. */
    public function delete(Supplier $supplier): void
    {
        $this->rules->requireRole(...ApprovalRules::APPROVER_ROLES);

        DB::transaction(function () use ($supplier) {
            $row = DB::table('suppliers')->where('supplier_id', $supplier->supplier_id)->lockForUpdate()->first([...self::FIELDS, 'source']);
            if (! $row) {
                throw new ProcurementException('This supplier was already deleted.', 404);
            }
            if ($used = $this->usedIn($supplier->supplier_id)) {
                throw new ProcurementException("{$row->name} can't be deleted, because it has ".implode(' and ', array_slice($used, 0, 2)).'.');
            }
            DB::table('suppliers')->where('supplier_id', $supplier->supplier_id)->delete();
            $this->log('SUPPLIER_DELETED', $supplier->supplier_id, (array) $row, ['supplier' => $row->name]);
        });
    }

    /** @return string[] what still refers to this supplier, e.g. ['orders', 'bills']; empty = may be deleted */
    public function usedIn(int $supplierId): array
    {
        return array_values(array_filter(
            self::USED_IN,
            fn (string $table) => DB::table($table)->where('supplier_id', $supplierId)->exists(),
            ARRAY_FILTER_USE_KEY,
        ));
    }

    private static function fields(array $data): array
    {
        return array_combine(self::FIELDS, array_map(fn ($f) => $data[$f] ?? null, self::FIELDS));
    }

    /** Supplier ids are integers and entity_id is a uuid, so the id goes in the values. */
    private function log(string $action, int $supplierId, ?array $old, array $new): void
    {
        $this->audit->log($action, 'vendor', null, $old, ['supplier_id' => $supplierId] + $new);
    }
}
