-- =============================================================================
-- AURA ERP · Procurement P2a: request types — ROLLBACK
-- For: Supabase SQL Editor (run the whole file at once). Undoes P2a_apply.sql.
-- NOT RUN by procurement.
--
-- !! Drops procurement_requests.request_type, source_recommendation_id,
-- !! source_opportunity_id, category, brand, unit_of_measure (and their data).
--
-- * One transaction: all or nothing.
-- * Refuses to run (nothing changed) while any request has request_type =
--   'new_item': without these columns those requests would lose what
--   product they are for. Cancel or convert them first.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

DO $$
DECLARE n_new int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'procurement_requests' AND column_name = 'request_type') THEN
    RAISE EXCEPTION 'P2a does not look applied (request_type missing). Nothing was changed.';
  END IF;
  EXECUTE 'SELECT count(*) FROM procurement_requests WHERE request_type = ''new_item''' INTO n_new;
  IF n_new > 0 THEN
    RAISE EXCEPTION 'Cannot roll back: % new_item request(s) would lose their product description. Nothing was changed.', n_new;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2026_12_02_000001_add_request_type_and_sources_to_procurement_requests
-- -----------------------------------------------------------------------------
ALTER TABLE procurement_requests DROP CONSTRAINT IF EXISTS procurement_requests_request_type_check;
alter table "procurement_requests" drop constraint "procurement_requests_source_recommendation_id_fkey";
alter table "procurement_requests" drop constraint "procurement_requests_source_opportunity_id_fkey";
drop index "procurement_requests_request_type_idx";
drop index "procurement_requests_source_recommendation_id_idx";
drop index "procurement_requests_source_opportunity_id_idx";
alter table "procurement_requests" drop column "request_type", drop column "source_recommendation_id", drop column "source_opportunity_id", drop column "category", drop column "brand", drop column "unit_of_measure";

COMMIT;
