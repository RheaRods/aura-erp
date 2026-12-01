<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * purchase_orders.vendor_id, vendor_quotes.vendor_id and
 * vendor_ai_scores.vendor_id are NOT NULL references to the legacy vendors
 * table. New records point at suppliers (migration 000001) and have no
 * vendors row, so vendor_id must allow NULL. Existing rows are unchanged.
 *
 * Rollback: restores NOT NULL. Only possible while no row has a NULL vendor_id;
 * down() checks and stops with a clear message instead of failing halfway.
 */
return new class extends Migration
{
    private array $tables = ['purchase_orders', 'vendor_quotes', 'vendor_ai_scores'];

    public function up(): void
    {
        foreach ($this->tables as $table) {
            DB::statement("ALTER TABLE {$table} ALTER COLUMN vendor_id DROP NOT NULL");
        }
    }

    public function down(): void
    {
        foreach ($this->tables as $table) {
            $nulls = DB::table($table)->whereNull('vendor_id')->count();
            if ($nulls > 0) {
                throw new RuntimeException("Cannot restore NOT NULL on {$table}.vendor_id: {$nulls} row(s) have no vendor.");
            }
        }
        foreach ($this->tables as $table) {
            DB::statement("ALTER TABLE {$table} ALTER COLUMN vendor_id SET NOT NULL");
        }
    }
};
