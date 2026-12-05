-- =============================================================================
-- AURA ERP · Demand Forecast F2: one NEW table (the full result) — APPLY
-- For: Supabase SQL Editor. Run F1_apply.sql first.
-- These tables are not on the Demand Forecast owner's list, so the DB owner (Rhea) approves first.
-- Review: docs/migrations/F_REVIEW.md      Undo: docs/migrations/F2_rollback.sql
-- Nothing existing is changed. One transaction: all or nothing.
-- =============================================================================

BEGIN;

-- The whole result the Demand Forecast page shows (reorder cards, graph, track record,
-- slow movers, expiry risk), so it survives a restart and can be looked back on.
CREATE TABLE IF NOT EXISTS public.forecast_runs (
  run_id        serial PRIMARY KEY,
  created_at    timestamp NOT NULL DEFAULT now(),
  as_of         date      NOT NULL,        -- the last day of sales the forecast saw
  history_days  integer   NOT NULL,
  lead_days     integer   NOT NULL,        -- the delivery time it assumed
  summary       jsonb     NOT NULL,        -- the four headline numbers
  result        jsonb     NOT NULL         -- everything the page shows
);
CREATE INDEX IF NOT EXISTS forecast_runs_recent ON public.forecast_runs (created_at DESC);

COMMIT;
