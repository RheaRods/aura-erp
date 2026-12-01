<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * Adds nullable integer links to the master tables, so procurement records can
 * point at suppliers.supplier_id and item_master.product_id instead of the
 * legacy vendors table / free-text product names. Only procurement tables
 * change; suppliers and item_master are referenced, not modified.
 *
 * Rollback: drops exactly these columns, foreign keys and indexes.
 */
return new class extends Migration
{
    /** table => [new column => [referenced table, referenced column]] */
    private array $columns = [
        'procurement_requests' => [
            'product_id' => ['item_master', 'product_id'],
            'supplier_id' => ['suppliers', 'supplier_id'],
        ],
        'purchase_orders' => [
            'supplier_id' => ['suppliers', 'supplier_id'],
        ],
        'po_lines' => [
            'product_id' => ['item_master', 'product_id'],
        ],
        'vendor_quotes' => [
            'supplier_id' => ['suppliers', 'supplier_id'],
        ],
        'vendor_ai_scores' => [
            'supplier_id' => ['suppliers', 'supplier_id'],
        ],
    ];

    public function up(): void
    {
        foreach ($this->columns as $table => $cols) {
            Schema::table($table, function (Blueprint $t) use ($table, $cols) {
                foreach ($cols as $column => [$refTable, $refColumn]) {
                    // integer, matching suppliers.supplier_id / item_master.product_id
                    $t->integer($column)->nullable();
                    $t->foreign($column, "{$table}_{$column}_fkey")
                        ->references($refColumn)->on($refTable)
                        ->restrictOnDelete(); // keep the procurement history intact
                    $t->index($column, "{$table}_{$column}_idx");
                }
            });
        }
    }

    public function down(): void
    {
        foreach (array_reverse($this->columns, true) as $table => $cols) {
            Schema::table($table, function (Blueprint $t) use ($table, $cols) {
                foreach (array_keys($cols) as $column) {
                    $t->dropForeign("{$table}_{$column}_fkey");
                    $t->dropIndex("{$table}_{$column}_idx");
                    $t->dropColumn($column);
                }
            });
        }
    }
};
