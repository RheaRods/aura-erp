-- =============================================================================
-- AURA ERP · Procurement P2a: request types (reorder / new_item) — APPLY
-- For: Supabase SQL Editor (run the whole file at once).
-- Generated from backend/app/Modules/Procurement/Database/migrations/
-- 2026_12_02_000001_add_request_type_and_sources_to_procurement_requests.php
-- by Laravel's own schema grammar, offline. NOT RUN by procurement.
--
-- Review: docs/migrations/P2a_REVIEW.md      Undo: docs/migrations/P2a_rollback.sql
--
-- * One transaction: all or nothing.
-- * Changes ONLY procurement_requests (procurement's own table). Tanvi's
--   ai_recommendations / inventory_opportunities are referenced, not modified.
-- * Additive: every existing request becomes request_type = 'reorder';
--   nothing is deleted, renamed or retyped.
-- * Stops with a clear error, changing nothing, if already applied.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'procurement_requests' AND column_name = 'request_type') THEN
    RAISE EXCEPTION 'P2a looks already applied (procurement_requests.request_type exists). Nothing was changed.';
  END IF;
  IF to_regclass('public.ai_recommendations') IS NULL OR to_regclass('public.inventory_opportunities') IS NULL THEN
    RAISE EXCEPTION 'Expected tables ai_recommendations / inventory_opportunities are missing. Nothing was changed.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2026_12_02_000001_add_request_type_and_sources_to_procurement_requests
-- -----------------------------------------------------------------------------
alter table "procurement_requests" add column "request_type" text not null default 'reorder';
alter table "procurement_requests" add column "source_recommendation_id" integer null;
alter table "procurement_requests" add column "source_opportunity_id" integer null;
alter table "procurement_requests" add column "category" text null;
alter table "procurement_requests" add column "brand" text null;
alter table "procurement_requests" add column "unit_of_measure" text null;
alter table "procurement_requests" add constraint "procurement_requests_source_recommendation_id_fkey" foreign key ("source_recommendation_id") references "ai_recommendations" ("recommend_id") on delete set null;
alter table "procurement_requests" add constraint "procurement_requests_source_opportunity_id_fkey" foreign key ("source_opportunity_id") references "inventory_opportunities" ("opportunity_id") on delete set null;
create index "procurement_requests_request_type_idx" on "procurement_requests" ("request_type");
create index "procurement_requests_source_recommendation_id_idx" on "procurement_requests" ("source_recommendation_id");
create index "procurement_requests_source_opportunity_id_idx" on "procurement_requests" ("source_opportunity_id");
ALTER TABLE procurement_requests ADD CONSTRAINT procurement_requests_request_type_check CHECK (request_type IN ('reorder', 'new_item'));

COMMIT;

-- Verify afterwards (read-only):
-- SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
--  WHERE table_name = 'procurement_requests' AND column_name IN ('request_type','source_recommendation_id','source_opportunity_id','category','brand','unit_of_measure');
-- SELECT request_type, count(*) FROM procurement_requests GROUP BY 1;
