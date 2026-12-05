-- =============================================================================
-- AURA ERP · Procurement P7: one purchase order can carry several requested items — APPLY
-- For: Supabase SQL Editor. NOT RUN by procurement.
-- Review: docs/migrations/P7_REVIEW.md      Undo: docs/migrations/P7_rollback.sql
-- Adds one nullable column. No row is deleted. One transaction: all or nothing.
-- =============================================================================

BEGIN;

ALTER TABLE public.po_lines
  ADD COLUMN procurement_request_id uuid NULL
  REFERENCES public.procurement_requests (id) ON DELETE RESTRICT;

CREATE INDEX po_lines_procurement_request_id_idx ON public.po_lines (procurement_request_id);

-- Every existing order has one line, from its order's request: copy that link down.
UPDATE public.po_lines l
SET    procurement_request_id = po.procurement_request_id
FROM   public.purchase_orders po
WHERE  po.id = l.po_id
  AND  l.procurement_request_id IS NULL;

COMMIT;

-- Check (read-only): both numbers should be equal.
SELECT count(*) AS lines, count(procurement_request_id) AS lines_with_request FROM public.po_lines;
