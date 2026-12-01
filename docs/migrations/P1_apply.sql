-- =============================================================================
-- AURA ERP · Procurement P1 schema changes: APPLY
-- For: Supabase SQL Editor (run the whole file at once).
-- Generated from backend/app/Modules/Procurement/Database/migrations/
-- (000001–000007) by Laravel's own schema grammar, offline. NOT RUN by procurement.
--
-- Plain-language review: docs/migrations/P1_REVIEW.md
-- Undo:                  docs/migrations/P1_rollback.sql
--
-- * One transaction: either every change applies, or none does.
-- * Touches procurement tables only. suppliers / item_master / user_profiles
--   are referenced by new foreign keys, never modified.
-- * Additive: nothing is deleted, renamed or retyped. Existing rows stay valid.
-- * Stops with a clear error, changing nothing, if P1 was already applied.
--
-- After applying: set PROCUREMENT_PO_STATUS_CHECK=v2 in backend/.env.
-- This script doesn't create or use Laravel's `migrations` table; the
-- Laravel migrate commands stay locked on the shared DB.
-- =============================================================================

BEGIN;

-- Don't wait forever on locks held by the running app.
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

-- Preflight: refuse to run twice or on an unexpected schema.
DO $$
BEGIN
  IF to_regclass('public.procurement_shortlists') IS NOT NULL
     OR to_regclass('public.po_dispatch_attempts') IS NOT NULL
     OR to_regclass('public.vendor_responses') IS NOT NULL THEN
    RAISE EXCEPTION 'P1 looks already applied (new tables exist). Nothing was changed.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'purchase_orders' AND column_name = 'supplier_id') THEN
    RAISE EXCEPTION 'P1 looks already applied (purchase_orders.supplier_id exists). Nothing was changed.';
  END IF;
  IF to_regclass('public.suppliers') IS NULL OR to_regclass('public.item_master') IS NULL
     OR to_regclass('public.user_profiles') IS NULL THEN
    RAISE EXCEPTION 'Expected tables suppliers / item_master / user_profiles are missing. Nothing was changed.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2026_12_01_000001_add_supplier_and_product_refs_to_procurement_tables
-- -----------------------------------------------------------------------------
alter table "procurement_requests" add column "product_id" integer null;
alter table "procurement_requests" add constraint "procurement_requests_product_id_fkey" foreign key ("product_id") references "item_master" ("product_id") on delete restrict;
create index "procurement_requests_product_id_idx" on "procurement_requests" ("product_id");
alter table "procurement_requests" add column "supplier_id" integer null;
alter table "procurement_requests" add constraint "procurement_requests_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
create index "procurement_requests_supplier_id_idx" on "procurement_requests" ("supplier_id");
alter table "purchase_orders" add column "supplier_id" integer null;
alter table "purchase_orders" add constraint "purchase_orders_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
create index "purchase_orders_supplier_id_idx" on "purchase_orders" ("supplier_id");
alter table "po_lines" add column "product_id" integer null;
alter table "po_lines" add constraint "po_lines_product_id_fkey" foreign key ("product_id") references "item_master" ("product_id") on delete restrict;
create index "po_lines_product_id_idx" on "po_lines" ("product_id");
alter table "vendor_quotes" add column "supplier_id" integer null;
alter table "vendor_quotes" add constraint "vendor_quotes_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
create index "vendor_quotes_supplier_id_idx" on "vendor_quotes" ("supplier_id");
alter table "vendor_ai_scores" add column "supplier_id" integer null;
alter table "vendor_ai_scores" add constraint "vendor_ai_scores_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
create index "vendor_ai_scores_supplier_id_idx" on "vendor_ai_scores" ("supplier_id");

-- -----------------------------------------------------------------------------
-- 2026_12_01_000002_make_legacy_vendor_id_nullable
-- -----------------------------------------------------------------------------
ALTER TABLE purchase_orders ALTER COLUMN vendor_id DROP NOT NULL;
ALTER TABLE vendor_quotes ALTER COLUMN vendor_id DROP NOT NULL;
ALTER TABLE vendor_ai_scores ALTER COLUMN vendor_id DROP NOT NULL;

-- -----------------------------------------------------------------------------
-- 2026_12_01_000003_create_procurement_shortlists_table
-- -----------------------------------------------------------------------------
create table "procurement_shortlists" ("id" uuid not null default gen_random_uuid(), "request_id" uuid not null, "supplier_id" integer not null, "rank" smallint not null, "scores" jsonb null, "source" text not null default 'manual', "status" text not null default 'proposed', "notes" text null, "created_by" uuid null, "approved_by" uuid null, "approved_at" timestamp(0) with time zone null, "decision_comment" text null, "created_at" timestamp(6) with time zone not null default now(), "updated_at" timestamp(6) with time zone not null default now());
alter table "procurement_shortlists" add constraint "procurement_shortlists_request_id_fkey" foreign key ("request_id") references "procurement_requests" ("id") on delete cascade;
alter table "procurement_shortlists" add constraint "procurement_shortlists_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
alter table "procurement_shortlists" add constraint "procurement_shortlists_created_by_fkey" foreign key ("created_by") references "user_profiles" ("id");
alter table "procurement_shortlists" add constraint "procurement_shortlists_approved_by_fkey" foreign key ("approved_by") references "user_profiles" ("id");
alter table "procurement_shortlists" add constraint "procurement_shortlists_request_rank_key" unique ("request_id", "rank");
alter table "procurement_shortlists" add constraint "procurement_shortlists_request_supplier_key" unique ("request_id", "supplier_id");
create index "procurement_shortlists_supplier_id_idx" on "procurement_shortlists" ("supplier_id");
alter table "procurement_shortlists" add primary key ("id");
ALTER TABLE procurement_shortlists ADD CONSTRAINT procurement_shortlists_rank_check CHECK (rank BETWEEN 1 AND 3);
ALTER TABLE procurement_shortlists ADD CONSTRAINT procurement_shortlists_source_check CHECK (source IN ('ai', 'manual'));
ALTER TABLE procurement_shortlists ADD CONSTRAINT procurement_shortlists_status_check CHECK (status IN ('proposed', 'approved', 'rejected'));

-- -----------------------------------------------------------------------------
-- 2026_12_01_000004_create_po_dispatch_attempts_table
-- -----------------------------------------------------------------------------
create table "po_dispatch_attempts" ("id" uuid not null default gen_random_uuid(), "po_id" uuid not null, "supplier_id" integer not null, "rank" smallint not null, "sent_at" timestamp(0) with time zone null, "deadline_at" timestamp(0) with time zone null, "reminder_sent_at" timestamp(0) with time zone null, "outcome" text not null default 'pending', "created_at" timestamp(6) with time zone not null default now(), "updated_at" timestamp(6) with time zone not null default now());
alter table "po_dispatch_attempts" add constraint "po_dispatch_attempts_po_id_fkey" foreign key ("po_id") references "purchase_orders" ("id") on delete cascade;
alter table "po_dispatch_attempts" add constraint "po_dispatch_attempts_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
create index "po_dispatch_attempts_po_id_idx" on "po_dispatch_attempts" ("po_id");
create index "po_dispatch_attempts_outcome_deadline_idx" on "po_dispatch_attempts" ("outcome", "deadline_at");
alter table "po_dispatch_attempts" add primary key ("id");
ALTER TABLE po_dispatch_attempts ADD CONSTRAINT po_dispatch_attempts_rank_check CHECK (rank BETWEEN 1 AND 3);
ALTER TABLE po_dispatch_attempts ADD CONSTRAINT po_dispatch_attempts_outcome_check CHECK (outcome IN ('pending', 'confirmed', 'declined', 'timeout', 'cancelled'));

-- -----------------------------------------------------------------------------
-- 2026_12_01_000005_create_vendor_responses_table
-- -----------------------------------------------------------------------------
create table "vendor_responses" ("id" uuid not null default gen_random_uuid(), "po_id" uuid not null, "supplier_id" integer not null, "channel" text not null, "raw_text" text null, "intent" text not null, "counter_price" decimal(12, 2) null, "counter_qty" decimal(12, 2) null, "confidence" decimal(4, 3) null, "handled_by" uuid null, "handled_at" timestamp(0) with time zone null, "received_at" timestamp(0) with time zone not null default CURRENT_TIMESTAMP, "created_at" timestamp(6) with time zone not null default now(), "updated_at" timestamp(6) with time zone not null default now());
alter table "vendor_responses" add constraint "vendor_responses_po_id_fkey" foreign key ("po_id") references "purchase_orders" ("id") on delete cascade;
alter table "vendor_responses" add constraint "vendor_responses_supplier_id_fkey" foreign key ("supplier_id") references "suppliers" ("supplier_id") on delete restrict;
alter table "vendor_responses" add constraint "vendor_responses_handled_by_fkey" foreign key ("handled_by") references "user_profiles" ("id");
create index "vendor_responses_po_id_idx" on "vendor_responses" ("po_id");
alter table "vendor_responses" add primary key ("id");
ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_channel_check CHECK (channel IN ('button', 'email', 'manual'));
ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_intent_check CHECK (intent IN ('confirm', 'decline', 'counter', 'partial', 'question'));
ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_counter_price_check CHECK (counter_price IS NULL OR counter_price >= 0);
ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_counter_qty_check CHECK (counter_qty IS NULL OR counter_qty > 0);
ALTER TABLE vendor_responses ADD CONSTRAINT vendor_responses_confidence_check CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1));

-- -----------------------------------------------------------------------------
-- 2026_12_01_000006_add_delivery_review_to_goods_receipts
-- -----------------------------------------------------------------------------
alter table "goods_receipts" add column "condition" text null;
alter table "goods_receipts" add column "damaged_qty" decimal(12, 2) not null default '0';
alter table "goods_receipts" add column "wrong_brand" boolean not null default '0';
alter table "goods_receipts" add column "rating" smallint null;
alter table "goods_receipts" add column "review_comments" text null;
ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_condition_check CHECK (condition IS NULL OR condition IN ('good', 'partially_damaged', 'damaged'));
ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_damaged_qty_check CHECK (damaged_qty >= 0);
ALTER TABLE goods_receipts ADD CONSTRAINT goods_receipts_rating_check CHECK (rating IS NULL OR rating BETWEEN 1 AND 5);

-- -----------------------------------------------------------------------------
-- 2026_12_01_000007_widen_status_and_audit_checks
-- -----------------------------------------------------------------------------
ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_status_check CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'partially_received'::text, 'received'::text, 'closed'::text, 'cancelled'::text, 'pending_approval'::text, 'approved'::text, 'confirmed'::text, 'declined'::text, 'dispatched'::text, 'out_for_delivery'::text, 'delivered'::text]));
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_entity_type_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_entity_type_check CHECK (entity_type = ANY (ARRAY['procurement_request'::text, 'purchase_order'::text, 'vendor'::text, 'goods_receipt'::text, 'vendor_evaluation'::text, 'procurement_shortlist'::text, 'po_dispatch_attempt'::text, 'vendor_response'::text]));

COMMIT;

-- Verify afterwards (read-only):
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--  WHERE conname IN ('purchase_orders_status_check', 'audit_log_entity_type_check');
-- SELECT to_regclass('public.procurement_shortlists'), to_regclass('public.po_dispatch_attempts'),
--        to_regclass('public.vendor_responses');
