-- =============================================================================
-- AURA ERP · Procurement P7 — ROLLBACK (undo P7_apply.sql)
-- Run only if P7 must be undone. Orders that already carry several items keep
-- their lines; only the link from each line to its request is lost.
-- =============================================================================

BEGIN;
DROP INDEX IF EXISTS public.po_lines_procurement_request_id_idx;
ALTER TABLE public.po_lines DROP COLUMN IF EXISTS procurement_request_id;
COMMIT;
