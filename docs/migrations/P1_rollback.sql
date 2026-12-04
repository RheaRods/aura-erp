-- =============================================================================
-- AURA ERP · Procurement P1 schema changes: ROLLBACK
-- For: Supabase SQL Editor (run the whole file at once). Undoes P1_apply.sql.
-- NOT RUN by procurement.
--
-- !! DESTRUCTIVE for P1 data: drops procurement_shortlists, po_dispatch_attempts,
-- !! vendor_responses and the new columns (supplier_id / product_id on the
-- !! procurement tables; condition / damaged_qty / wrong_brand / rating /
-- !! review_comments on goods_receipts), including any data in them.
-- !! Export that data first if you need it.
--
-- * One transaction: either everything is undone, or nothing is.
-- * Refuses to run, changing nothing, if:
--     - P1 isn't applied;
--     - a purchase_orders row uses a new status, or an audit_log row a new
--       entity_type (the original CHECKs would reject them); or
--     - a purchase_orders / vendor_quotes / vendor_ai_scores row has no
--       vendor_id (NOT NULL can't be restored).
--   Fix or remove those rows first.
--
-- After rolling back: set PROCUREMENT_PO_STATUS_CHECK=legacy in backend/.env.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

-- Guards (the SQL equivalent of the safety checks in the migrations' down()).
DO $$
DECLARE
  n_status int; n_audit int; n_po int; n_quotes int; n_scores int;
BEGIN
  IF to_regclass('public.procurement_shortlists') IS NULL THEN
    RAISE EXCEPTION 'P1 does not look applied (procurement_shortlists missing). Nothing was changed.';
  END IF;

  SELECT count(*) INTO n_status FROM purchase_orders
   WHERE status IN ('pending_approval', 'approved', 'confirmed', 'declined', 'dispatched', 'out_for_delivery', 'delivered');
  SELECT count(*) INTO n_audit FROM audit_log
   WHERE entity_type IN ('procurement_shortlist', 'po_dispatch_attempt', 'vendor_response');
  IF n_status > 0 OR n_audit > 0 THEN
    RAISE EXCEPTION 'Cannot restore the original CHECKs: % purchase_orders and % audit_log rows use new values. Nothing was changed.', n_status, n_audit;
  END IF;

  SELECT count(*) INTO n_po     FROM purchase_orders  WHERE vendor_id IS NULL;
  SELECT count(*) INTO n_quotes FROM vendor_quotes    WHERE vendor_id IS NULL;
  SELECT count(*) INTO n_scores FROM vendor_ai_scores WHERE vendor_id IS NULL;
  IF n_po > 0 OR n_quotes > 0 OR n_scores > 0 THEN
    RAISE EXCEPTION 'Cannot restore NOT NULL on vendor_id: % purchase_orders, % vendor_quotes, % vendor_ai_scores rows have none. Nothing was changed.', n_po, n_quotes, n_scores;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2026_12_01_000007_widen_status_and_audit_checks: restore the original CHECKs
-- -----------------------------------------------------------------------------
ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_status_check CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'partially_received'::text, 'received'::text, 'closed'::text, 'cancelled'::text]));
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_entity_type_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_entity_type_check CHECK (entity_type = ANY (ARRAY['procurement_request'::text, 'purchase_order'::text, 'vendor'::text, 'goods_receipt'::text, 'vendor_evaluation'::text]));

-- -----------------------------------------------------------------------------
-- 2026_12_01_000006_add_delivery_review_to_goods_receipts
-- -----------------------------------------------------------------------------
ALTER TABLE goods_receipts DROP CONSTRAINT IF EXISTS goods_receipts_rating_check;
ALTER TABLE goods_receipts DROP CONSTRAINT IF EXISTS goods_receipts_damaged_qty_check;
ALTER TABLE goods_receipts DROP CONSTRAINT IF EXISTS goods_receipts_condition_check;
alter table "goods_receipts" drop column "condition", drop column "damaged_qty", drop column "wrong_brand", drop column "rating", drop column "review_comments";

-- -----------------------------------------------------------------------------
-- 2026_12_01_000005_create_vendor_responses_table
-- -----------------------------------------------------------------------------
drop table if exists "vendor_responses";

-- -----------------------------------------------------------------------------
-- 2026_12_01_000004_create_po_dispatch_attempts_table
-- -----------------------------------------------------------------------------
drop table if exists "po_dispatch_attempts";

-- -----------------------------------------------------------------------------
-- 2026_12_01_000003_create_procurement_shortlists_table
-- -----------------------------------------------------------------------------
drop table if exists "procurement_shortlists";

-- -----------------------------------------------------------------------------
-- 2026_12_01_000002_make_legacy_vendor_id_nullable: restore NOT NULL (guarded above)
-- -----------------------------------------------------------------------------
ALTER TABLE purchase_orders ALTER COLUMN vendor_id SET NOT NULL;
ALTER TABLE vendor_quotes ALTER COLUMN vendor_id SET NOT NULL;
ALTER TABLE vendor_ai_scores ALTER COLUMN vendor_id SET NOT NULL;

-- -----------------------------------------------------------------------------
-- 2026_12_01_000001_add_supplier_and_product_refs_to_procurement_tables
-- -----------------------------------------------------------------------------
alter table "vendor_ai_scores" drop constraint "vendor_ai_scores_supplier_id_fkey";
drop index "vendor_ai_scores_supplier_id_idx";
alter table "vendor_ai_scores" drop column "supplier_id";
alter table "vendor_quotes" drop constraint "vendor_quotes_supplier_id_fkey";
drop index "vendor_quotes_supplier_id_idx";
alter table "vendor_quotes" drop column "supplier_id";
alter table "po_lines" drop constraint "po_lines_product_id_fkey";
drop index "po_lines_product_id_idx";
alter table "po_lines" drop column "product_id";
alter table "purchase_orders" drop constraint "purchase_orders_supplier_id_fkey";
drop index "purchase_orders_supplier_id_idx";
alter table "purchase_orders" drop column "supplier_id";
alter table "procurement_requests" drop constraint "procurement_requests_product_id_fkey";
drop index "procurement_requests_product_id_idx";
alter table "procurement_requests" drop column "product_id";
alter table "procurement_requests" drop constraint "procurement_requests_supplier_id_fkey";
drop index "procurement_requests_supplier_id_idx";
alter table "procurement_requests" drop column "supplier_id";

COMMIT;
