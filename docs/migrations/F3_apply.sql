-- =============================================================================
-- AURA ERP · Demand Forecast F3: one table for decisions on reorder cards — APPLY
-- For: Supabase SQL Editor. Run F1 and F2 first.
-- A NEW table, so the DB owner (Rhea) approves first. Nothing existing is changed.
-- Review: docs/migrations/F_REVIEW.md      Undo: docs/migrations/F3_rollback.sql
-- =============================================================================

BEGIN;

-- What a person decided about each reorder card: approve it, change its quantity, or remove it.
-- Approving records the decision only. It creates no order; Procurement lists approved rows under "From forecasting" (read only) and a person creates the request there.
CREATE TABLE IF NOT EXISTS public.forecast_approvals (
  approval_id        serial PRIMARY KEY,
  product_id         integer NOT NULL REFERENCES public.item_master(product_id),
  as_of              date    NOT NULL,       -- the day of sales the forecast covered
  status             text    NOT NULL CHECK (status IN ('pending', 'approved', 'removed')),
  quantity           integer NOT NULL CHECK (quantity >= 0),   -- what the person wants to order
  suggested_quantity integer,                -- what the forecast had suggested
  decided_by         text    NOT NULL DEFAULT 'manager',
  decided_at         timestamp NOT NULL DEFAULT now(),
  UNIQUE (product_id, as_of)                 -- one live decision per product per forecast day
);
CREATE INDEX IF NOT EXISTS forecast_approvals_by_status
  ON public.forecast_approvals (status, as_of DESC);

COMMIT;
