-- AURA ERP · Demand Forecast F2 — ROLLBACK. Drops the table F2_apply.sql created.
-- This deletes the saved results. demand_forecast is not touched.
BEGIN;
DROP TABLE IF EXISTS public.forecast_runs;
COMMIT;
