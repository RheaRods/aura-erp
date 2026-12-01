<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * PROPOSAL, for the DB owner to review and apply. Not run by procurement.
 *
 * 1. purchase_orders_status_check: today allows only draft, sent,
 *    partially_received, received, closed, cancelled. Widened to ALSO allow the
 *    new flow statuses (pending_approval, approved, confirmed, declined,
 *    dispatched, out_for_delivery, delivered). Old values stay valid.
 * 2. audit_log_entity_type_check: also allow procurement_shortlist,
 *    po_dispatch_attempt, vendor_response. Old values stay valid.
 *
 * created_via: NOT changed. It already exists live as
 * text NOT NULL DEFAULT 'manual'.
 *
 * After applying, set PROCUREMENT_PO_STATUS_CHECK=v2 in backend/.env.
 *
 * Rollback: restores the original CHECKs. Only possible while no row uses a
 * new value; down() checks first and stops with a clear message.
 */
return new class extends Migration
{
    private const PO_LEGACY = ['draft', 'sent', 'partially_received', 'received', 'closed', 'cancelled'];
    private const PO_NEW = ['pending_approval', 'approved', 'confirmed', 'declined', 'dispatched', 'out_for_delivery', 'delivered'];

    private const AUDIT_LEGACY = ['procurement_request', 'purchase_order', 'vendor', 'goods_receipt', 'vendor_evaluation'];
    private const AUDIT_NEW = ['procurement_shortlist', 'po_dispatch_attempt', 'vendor_response'];

    public function up(): void
    {
        $this->replaceCheck('purchase_orders', 'purchase_orders_status_check', 'status', [...self::PO_LEGACY, ...self::PO_NEW]);
        $this->replaceCheck('audit_log', 'audit_log_entity_type_check', 'entity_type', [...self::AUDIT_LEGACY, ...self::AUDIT_NEW]);
    }

    public function down(): void
    {
        $poRows = DB::table('purchase_orders')->whereIn('status', self::PO_NEW)->count();
        $auditRows = DB::table('audit_log')->whereIn('entity_type', self::AUDIT_NEW)->count();
        if ($poRows > 0 || $auditRows > 0) {
            throw new RuntimeException("Cannot restore the original CHECKs: {$poRows} purchase_orders and {$auditRows} audit_log rows use the new values.");
        }

        $this->replaceCheck('purchase_orders', 'purchase_orders_status_check', 'status', self::PO_LEGACY);
        $this->replaceCheck('audit_log', 'audit_log_entity_type_check', 'entity_type', self::AUDIT_LEGACY);
    }

    private function replaceCheck(string $table, string $name, string $column, array $values): void
    {
        $list = implode(', ', array_map(fn ($v) => "'".$v."'::text", $values));
        DB::statement("ALTER TABLE {$table} DROP CONSTRAINT IF EXISTS {$name}");
        DB::statement("ALTER TABLE {$table} ADD CONSTRAINT {$name} CHECK ({$column} = ANY (ARRAY[{$list}]))");
    }
};
