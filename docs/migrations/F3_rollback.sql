-- AURA ERP · Demand Forecast F3 — ROLLBACK. Drops the table F3_apply.sql created.
-- This deletes every approve / edit / remove decision made on the reorder cards.
BEGIN;
DROP TABLE IF EXISTS public.forecast_approvals;
COMMIT;
