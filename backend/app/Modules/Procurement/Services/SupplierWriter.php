<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\Supplier;
use Illuminate\Support\Facades\DB;

/**
 * INSERT-ONLY into suppliers (the discovery module's table): one row when
 * someone types in a supplier the store already knows.
 *
 * There is deliberately no update or delete method here, and the Supplier
 * model stays read-only. source is always 'existing', so these never mix with
 * the 'discovered' ones that the discovery module finds.
 */
final class SupplierWriter
{
    public function __construct(private readonly AuditLogger $audit) {}

    /** @param array{name: string, phone?: ?string, email?: ?string, city?: ?string, address?: ?string} $data */
    public function insertByHand(array $data): Supplier
    {
        return DB::transaction(function () use ($data) {
            $row = [
                'name' => $data['name'],
                'phone' => $data['phone'] ?? null,
                'email' => $data['email'] ?? null,
                'city' => $data['city'] ?? null,
                'address' => $data['address'] ?? null,
                'source' => 'existing',
                'is_previous_supplier' => false,
            ];
            $id = (int) DB::table('suppliers')->insertGetId($row, 'supplier_id');

            // supplier ids are integers, entity_id is a uuid: the id goes in the values
            $this->audit->log('SUPPLIER_ADDED', 'vendor', null, null, ['supplier_id' => $id, 'supplier' => $row['name'], 'source' => 'existing']);

            return Supplier::query()->findOrFail($id);
        });
    }
}
