-- =============================================================================
-- AURA ERP · Demand Forecast F2b: remove the level-change log that is no longer used — APPLY
-- The forecast no longer changes reorder levels (that is done elsewhere), so this table is empty and unused.
-- Only needed if F2_apply.sql was run BEFORE this change. Safe to run twice.
-- =============================================================================

-- Check first (read-only): does the table exist? The script below refuses to drop it if it holds any rows.
SELECT to_regclass('public.forecast_level_changes') IS NOT NULL AS table_exists;

BEGIN;

DO $$
DECLARE n bigint;
BEGIN
  IF to_regclass('public.forecast_level_changes') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.forecast_level_changes' INTO n;
    IF n > 0 THEN
      RAISE EXCEPTION 'forecast_level_changes has % rows. Nothing was dropped.', n;
    END IF;
  END IF;
END $$;

DROP TABLE IF EXISTS public.forecast_level_changes;

COMMIT;
