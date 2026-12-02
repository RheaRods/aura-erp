-- =============================================================================
-- AURA ERP · Procurement P6: move unused old tables and functions to "legacy" — APPLY
-- For: Supabase SQL Editor. NOT RUN by procurement.
-- Review: docs/migrations/P6_REVIEW.md      Undo: docs/migrations/P6_rollback.sql
-- Nothing is deleted. One transaction: all or nothing.
-- =============================================================================

-- Check first (read-only): every number must be 0.
SELECT (SELECT count(*) FROM public.vendors)            AS vendors,
       (SELECT count(*) FROM public.vendor_evaluations) AS vendor_evaluations,
       (SELECT count(*) FROM public.inventory)          AS inventory;

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.vendors)
     OR EXISTS (SELECT 1 FROM public.vendor_evaluations)
     OR EXISTS (SELECT 1 FROM public.inventory) THEN
    RAISE EXCEPTION 'An old table is in use again. Nothing was changed.';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS legacy;

ALTER TABLE public.vendor_evaluations SET SCHEMA legacy;
ALTER TABLE public.vendors            SET SCHEMA legacy;
ALTER TABLE public.inventory          SET SCHEMA legacy;

ALTER FUNCTION public.evaluate_vendors_for_request(uuid)                                          SET SCHEMA legacy;
ALTER FUNCTION public.approve_procurement_request(uuid, text, text)                               SET SCHEMA legacy;
ALTER FUNCTION public.approve_po(uuid)                                                            SET SCHEMA legacy;
ALTER FUNCTION public.reject_po(uuid, text)                                                       SET SCHEMA legacy;
ALTER FUNCTION public.record_goods_receipt(uuid, uuid, numeric, numeric, text, text, text, text)  SET SCHEMA legacy;
ALTER FUNCTION public.upsert_inventory_on_receipt(uuid, text, text, text, numeric)                SET SCHEMA legacy;

COMMIT;
