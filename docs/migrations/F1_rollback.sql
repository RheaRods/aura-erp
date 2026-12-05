-- AURA ERP · Demand Forecast F1 — ROLLBACK. Undoes F1_apply.sql.
-- Note: turning predicted_demand back into a whole number ROUNDS any decimals (2.9 becomes 3).
BEGIN;

DROP INDEX IF EXISTS public.forecast_features_one_per_day;
DROP INDEX IF EXISTS public.demand_forecast_product_day;
DROP INDEX IF EXISTS public.demand_forecast_one_per_run;

ALTER TABLE public.demand_forecast
  ALTER COLUMN predicted_demand TYPE integer USING round(predicted_demand)::integer;

COMMIT;
