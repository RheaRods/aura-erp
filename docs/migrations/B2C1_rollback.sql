-- =============================================================================
-- AURA ERP · B2C customer orders B2C1: ROLLBACK (undo B2C1_apply.sql)
-- Run only if B2C1 must be undone. This DELETES every customer order, order line,
-- stock hold and order history row. Nothing in any other table is touched:
-- stock_ledger, item_master, customers and users keep every row.
-- Check first (read-only):  SELECT count(*) FROM public.customer_orders;
-- =============================================================================

BEGIN;
DROP TABLE IF EXISTS public.customer_order_events;
DROP TABLE IF EXISTS public.stock_reservations;
DROP TABLE IF EXISTS public.customer_order_items;
DROP TABLE IF EXISTS public.customer_orders;
COMMIT;

-- Optional, and a decision for the DB owner, because it touches shared tables:
-- 1. sign-in tokens the customer app created (personal_access_tokens is shared with staff sign-in;
--    this line removes ONLY customer tokens):
-- DELETE FROM public.personal_access_tokens WHERE tokenable_type = 'App\Modules\CustomerOrders\Models\Customer';
-- 2. rows the customer app added to customers are NOT removed here. They cannot be told apart from
--    rows added any other way, so leave them unless the owner of customers decides otherwise.
