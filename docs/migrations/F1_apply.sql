-- =============================================================================
-- AURA ERP · Demand Forecast F1: make demand_forecast and forecast_features fit for real use — APPLY
-- For: Supabase SQL Editor. Only touches tables the Demand Forecast module owns.
-- Review: docs/migrations/F_REVIEW.md      Undo: docs/migrations/F1_rollback.sql
-- No rows are deleted. One transaction: all or nothing.
-- =============================================================================

-- Check first (read-only): both duplicate counts must be 0.
SELECT (SELECT count(*) FROM public.demand_forecast)  AS forecast_rows,
       (SELECT count(*) FROM public.forecast_features) AS feature_rows,
       (SELECT count(*) FROM (SELECT 1 FROM public.demand_forecast
                              GROUP BY product_id, forecast_date, created_at
                              HAVING count(*) > 1) d) AS duplicate_forecasts,
       (SELECT count(*) FROM (SELECT 1 FROM public.forecast_features
                              GROUP BY product_id, feature_date
                              HAVING count(*) > 1) d) AS duplicate_features;

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.demand_forecast
             GROUP BY product_id, forecast_date, created_at HAVING count(*) > 1)
     OR EXISTS (SELECT 1 FROM public.forecast_features
                GROUP BY product_id, feature_date HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Duplicate rows exist, so the one-per-run rule cannot be added. Nothing was changed.';
  END IF;
END $$;

-- 1. Keep the decimals. A product that sells 0.4 a day must not be stored as 0.
--    Existing whole numbers convert exactly (3 becomes 3.00).
ALTER TABLE public.demand_forecast
  ALTER COLUMN predicted_demand TYPE numeric(10,2) USING predicted_demand::numeric(10,2);

-- 2. One forecast per product per day per run. Running the forecast twice for the
--    same data day replaces the rows instead of piling up copies.
CREATE UNIQUE INDEX IF NOT EXISTS demand_forecast_one_per_run
  ON public.demand_forecast (product_id, forecast_date, created_at);

-- 3. The track record looks forecasts up by product and day.
CREATE INDEX IF NOT EXISTS demand_forecast_product_day
  ON public.demand_forecast (product_id, forecast_date);

-- 4. One feature row per product per data day, so a re-run updates it in place.
CREATE UNIQUE INDEX IF NOT EXISTS forecast_features_one_per_day
  ON public.forecast_features (product_id, feature_date);

COMMIT;
