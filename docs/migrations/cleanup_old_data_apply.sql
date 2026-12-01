-- =============================================================================
-- AURA ERP · Remove old pharmacy / office-IT test data from PROCUREMENT tables
-- For: Supabase SQL Editor.  NOT RUN by procurement.  Review: cleanup_old_data_REVIEW.md
-- Undo: cleanup_old_data_restore.sql
--
-- HOW TO RUN
--   A. Select ONLY "PART A – PREVIEW" below and run it. Check the list.
--   B. Then run the WHOLE file. PART A just repeats the read-only preview;
--      PART B does the cleanup in ONE transaction (all or nothing).
--
-- WHAT IT TOUCHES: procurement's own tables only: procurement_requests,
-- purchase_orders, po_lines, goods_receipts, vendor_quotes, vendor_ai_scores,
-- procurement_shortlists, po_dispatch_attempts, vendor_responses, the matching
-- audit_log rows, procurement's legacy `inventory` table (its 4 rows are old
-- test data AND point at the old goods receipts), and the legacy `vendors`
-- (6 US office/IT vendors) + `vendor_evaluations` (their 2 evaluations).
-- NOT touched: approval_thresholds, user_profiles and every teammate table.
--
-- The rows are picked by their EXACT ids (listed below, read from the live DB
-- on 2026-12-02), plus anything that hangs off them. New supermarket rows are
-- never touched.
-- =============================================================================


-- =============================================================================
-- PART A – PREVIEW (read-only): exactly what PART B will back up and delete
-- =============================================================================
WITH req AS (
  SELECT id FROM procurement_requests WHERE id IN (
    'c1111111-1111-1111-1111-111111111111',  -- PR-2026-0001 Q3 Office Supplies Restock
    'c2222222-2222-2222-2222-222222222222',  -- PR-2026-0002 New Server Rack Equipment
    '6344330a-3efb-4bdf-a30a-cd63ca18ae9a',  -- PR-2026-0003 Paracetamol 500mg
    '757a2bc9-9896-4192-a6b2-c83a33b16ca0',  -- PR-2026-0004 Toner Cartridge HP 26X
    '98548da0-120f-4d68-8276-27367083343e')), -- PR-2026-0005 ORS Sachets
po AS (
  SELECT id FROM purchase_orders WHERE id IN (
    'd1111111-1111-1111-1111-111111111111',  -- PO-2026-0001
    'd2222222-2222-2222-2222-222222222222',  -- PO-2026-0002
    'ee5ce4c9-703b-47c5-8eeb-567cb0fbc676',  -- PO-2026-0003
    'df4f14ab-48b6-4f05-a9fc-d47e71c08359')  -- PO-2026-0004
    OR procurement_request_id IN (SELECT id FROM req)),
line AS (SELECT id FROM po_lines WHERE po_id IN (SELECT id FROM po)),
rcpt AS (SELECT id FROM goods_receipts WHERE po_id IN (SELECT id FROM po) OR po_line_id IN (SELECT id FROM line)),
inv AS (SELECT id FROM inventory WHERE sku IN ('A4-REAM-500', 'SKU-TEST-1', 'SKU-TEST-2', 'TONER-HP-26X') OR last_receipt_id IN (SELECT id FROM rcpt)),
ven AS (
  SELECT id FROM vendors WHERE id IN (
    'a1111111-1111-1111-1111-111111111111',  -- Acme Industrial Supply
    'a2222222-2222-2222-2222-222222222222',  -- Pinnacle Components Ltd
    'a3333333-3333-3333-3333-333333333333',  -- Sterling Logistics Co
    'a4444444-4444-4444-4444-444444444444',  -- BrightWave Electronics
    'a5555555-5555-5555-5555-555555555555',  -- GreenLeaf Packaging
    'a6666666-6666-6666-6666-666666666666')), -- Fortress Security Systems
eva AS (SELECT id FROM vendor_evaluations WHERE vendor_id IN (SELECT id FROM ven)),
ent AS (
  SELECT id FROM req UNION SELECT id FROM po UNION SELECT id FROM line UNION SELECT id FROM rcpt
  UNION SELECT id FROM ven UNION SELECT id FROM eva
  UNION SELECT id FROM vendor_quotes WHERE request_id IN (SELECT id FROM req)
  UNION SELECT id FROM vendor_ai_scores WHERE request_id IN (SELECT id FROM req)
  UNION SELECT id FROM procurement_shortlists WHERE request_id IN (SELECT id FROM req)
  UNION SELECT id FROM po_dispatch_attempts WHERE po_id IN (SELECT id FROM po)
  UNION SELECT id FROM vendor_responses WHERE po_id IN (SELECT id FROM po))
SELECT 1 AS ord, 'procurement_requests' AS tbl, request_number AS key, coalesce(product_name, title) AS what FROM procurement_requests WHERE id IN (SELECT id FROM req)
UNION ALL SELECT 2, 'purchase_orders', po_number, status || ' · ₹' || total_amount FROM purchase_orders WHERE id IN (SELECT id FROM po)
UNION ALL SELECT 3, 'po_lines', (SELECT po_number FROM purchase_orders p WHERE p.id = l.po_id) || ' #' || l.line_number, l.item_description FROM po_lines l WHERE id IN (SELECT id FROM line)
UNION ALL SELECT 4, 'goods_receipts', (SELECT po_number FROM purchase_orders p WHERE p.id = g.po_id), 'qty ' || g.quantity_received || ' on ' || g.received_date FROM goods_receipts g WHERE id IN (SELECT id FROM rcpt)
UNION ALL SELECT 5, 'vendor_quotes',          '(rows)', count(*)::text FROM vendor_quotes          WHERE request_id IN (SELECT id FROM req)
UNION ALL SELECT 5, 'vendor_ai_scores',       '(rows)', count(*)::text FROM vendor_ai_scores       WHERE request_id IN (SELECT id FROM req)
UNION ALL SELECT 5, 'procurement_shortlists', '(rows)', count(*)::text FROM procurement_shortlists WHERE request_id IN (SELECT id FROM req)
UNION ALL SELECT 5, 'po_dispatch_attempts',   '(rows)', count(*)::text FROM po_dispatch_attempts   WHERE po_id IN (SELECT id FROM po)
UNION ALL SELECT 5, 'vendor_responses',       '(rows)', count(*)::text FROM vendor_responses       WHERE po_id IN (SELECT id FROM po)
UNION ALL SELECT 6, 'inventory', sku, product_name FROM inventory WHERE id IN (SELECT id FROM inv)
UNION ALL SELECT 7, 'vendor_evaluations', (SELECT name FROM vendors v WHERE v.id = e.vendor_id), 'evaluated ' || e.evaluation_date FROM vendor_evaluations e WHERE id IN (SELECT id FROM eva)
UNION ALL SELECT 8, 'vendors', name, source_type || ' · ' || status FROM vendors WHERE id IN (SELECT id FROM ven)
UNION ALL SELECT 9, 'audit_log', action, count(*)::text || ' row(s)' FROM audit_log WHERE entity_id IN (SELECT id FROM ent) GROUP BY action
ORDER BY ord, tbl, key;


-- =============================================================================
-- PART B – BACKUP + DELETE (one transaction)
-- =============================================================================
BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

-- ---- the exact rows to remove (same selection as the preview) --------------
CREATE TEMP TABLE cl_requests ON COMMIT DROP AS
  SELECT id FROM procurement_requests WHERE id IN (
    'c1111111-1111-1111-1111-111111111111', 'c2222222-2222-2222-2222-222222222222',
    '6344330a-3efb-4bdf-a30a-cd63ca18ae9a', '757a2bc9-9896-4192-a6b2-c83a33b16ca0',
    '98548da0-120f-4d68-8276-27367083343e');
CREATE TEMP TABLE cl_pos ON COMMIT DROP AS
  SELECT id FROM purchase_orders WHERE id IN (
    'd1111111-1111-1111-1111-111111111111', 'd2222222-2222-2222-2222-222222222222',
    'ee5ce4c9-703b-47c5-8eeb-567cb0fbc676', 'df4f14ab-48b6-4f05-a9fc-d47e71c08359')
    OR procurement_request_id IN (SELECT id FROM cl_requests);
CREATE TEMP TABLE cl_lines ON COMMIT DROP AS
  SELECT id FROM po_lines WHERE po_id IN (SELECT id FROM cl_pos);
CREATE TEMP TABLE cl_receipts ON COMMIT DROP AS
  SELECT id FROM goods_receipts WHERE po_id IN (SELECT id FROM cl_pos) OR po_line_id IN (SELECT id FROM cl_lines);
CREATE TEMP TABLE cl_inventory ON COMMIT DROP AS
  SELECT id FROM inventory WHERE sku IN ('A4-REAM-500', 'SKU-TEST-1', 'SKU-TEST-2', 'TONER-HP-26X')
    OR last_receipt_id IN (SELECT id FROM cl_receipts);
CREATE TEMP TABLE cl_vendors ON COMMIT DROP AS
  SELECT id FROM vendors WHERE id IN (
    'a1111111-1111-1111-1111-111111111111', 'a2222222-2222-2222-2222-222222222222',
    'a3333333-3333-3333-3333-333333333333', 'a4444444-4444-4444-4444-444444444444',
    'a5555555-5555-5555-5555-555555555555', 'a6666666-6666-6666-6666-666666666666');
CREATE TEMP TABLE cl_evaluations ON COMMIT DROP AS
  SELECT id FROM vendor_evaluations WHERE vendor_id IN (SELECT id FROM cl_vendors);
CREATE TEMP TABLE cl_entity_ids ON COMMIT DROP AS
  SELECT id FROM cl_requests UNION SELECT id FROM cl_pos UNION SELECT id FROM cl_lines UNION SELECT id FROM cl_receipts
  UNION SELECT id FROM cl_vendors UNION SELECT id FROM cl_evaluations
  UNION SELECT id FROM vendor_quotes WHERE request_id IN (SELECT id FROM cl_requests)
  UNION SELECT id FROM vendor_ai_scores WHERE request_id IN (SELECT id FROM cl_requests)
  UNION SELECT id FROM procurement_shortlists WHERE request_id IN (SELECT id FROM cl_requests)
  UNION SELECT id FROM po_dispatch_attempts WHERE po_id IN (SELECT id FROM cl_pos)
  UNION SELECT id FROM vendor_responses WHERE po_id IN (SELECT id FROM cl_pos);

-- ---- guard 1: not run before -------------------------------------------------
DO $$
BEGIN
  IF to_regclass('aura_backup._bak_procurement_requests_20261202') IS NOT NULL THEN
    RAISE EXCEPTION 'Cleanup stopped, nothing was changed: backup tables from 2026-12-02 already exist (was this already run?).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM cl_requests) AND NOT EXISTS (SELECT 1 FROM cl_pos) AND NOT EXISTS (SELECT 1 FROM cl_inventory)
     AND NOT EXISTS (SELECT 1 FROM cl_vendors) THEN
    RAISE EXCEPTION 'Cleanup stopped, nothing was changed: none of the old rows exist any more.';
  END IF;
END $$;

-- ---- guard 2: rows in OTHER modules that point at these rows ---------------
-- Any foreign key from a table outside this cleanup (e.g. invoices.purchase_order_id,
-- invoice_line_items.po_line_id, both ON DELETE RESTRICT) that still points at an
-- old row stops the script here, with a clear list, before anything changes.
DO $$
DECLARE
  r record; n bigint; idset text; problems text := '';
BEGIN
  FOR r IN
    SELECT con.conname, con.conrelid::regclass AS src, a.attname AS src_col, con.confrelid::regclass::text AS dst
    FROM pg_constraint con
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
    WHERE con.contype = 'f'
      AND con.confrelid::regclass::text IN ('procurement_requests', 'purchase_orders', 'po_lines', 'goods_receipts', 'inventory',
            'vendors', 'vendor_evaluations')
      AND con.conrelid::regclass::text NOT IN ('procurement_requests', 'purchase_orders', 'po_lines', 'goods_receipts',
            'vendor_quotes', 'vendor_ai_scores', 'procurement_shortlists', 'po_dispatch_attempts', 'vendor_responses',
            'inventory', 'audit_log', 'vendors', 'vendor_evaluations')
  LOOP
    idset := CASE r.dst WHEN 'procurement_requests' THEN 'cl_requests' WHEN 'purchase_orders' THEN 'cl_pos'
                        WHEN 'po_lines' THEN 'cl_lines' WHEN 'goods_receipts' THEN 'cl_receipts'
                        WHEN 'vendors' THEN 'cl_vendors' WHEN 'vendor_evaluations' THEN 'cl_evaluations' ELSE 'cl_inventory' END;
    EXECUTE format('SELECT count(*) FROM %s WHERE %I IN (SELECT id FROM %I)', r.src, r.src_col, idset) INTO n;
    IF n > 0 THEN
      problems := problems || format(E'\n  - %s row(s) in %s.%s (constraint %s) point at old %s', n, r.src, r.src_col, r.conname, r.dst);
    END IF;
  END LOOP;
  IF problems <> '' THEN
    RAISE EXCEPTION E'Cleanup stopped, nothing was changed. Rows owned by other modules still point at the old procurement data:%\nAsk those owners to unlink or remove them first, then run this again.', problems;
  END IF;
END $$;

-- ---- guard 3: procurement rows NOT being removed that still use an old vendor
DO $$
DECLARE problems text := ''; n bigint;
BEGIN
  SELECT count(*) INTO n FROM procurement_requests WHERE vendor_id IN (SELECT id FROM cl_vendors) AND id NOT IN (SELECT id FROM cl_requests);
  IF n > 0 THEN problems := problems || format(E'\n  - %s procurement_requests', n); END IF;
  SELECT count(*) INTO n FROM purchase_orders WHERE vendor_id IN (SELECT id FROM cl_vendors) AND id NOT IN (SELECT id FROM cl_pos);
  IF n > 0 THEN problems := problems || format(E'\n  - %s purchase_orders', n); END IF;
  SELECT count(*) INTO n FROM vendor_quotes WHERE vendor_id IN (SELECT id FROM cl_vendors) AND request_id NOT IN (SELECT id FROM cl_requests);
  IF n > 0 THEN problems := problems || format(E'\n  - %s vendor_quotes', n); END IF;
  SELECT count(*) INTO n FROM vendor_ai_scores WHERE vendor_id IN (SELECT id FROM cl_vendors) AND request_id NOT IN (SELECT id FROM cl_requests);
  IF n > 0 THEN problems := problems || format(E'\n  - %s vendor_ai_scores', n); END IF;
  IF problems <> '' THEN
    RAISE EXCEPTION E'Cleanup stopped, nothing was changed. These rows are not old test data but still use one of the old vendors:%\nRe-point or remove them first.', problems;
  END IF;
END $$;

-- ---- backup (private schema, not exposed by the Supabase API) ---------------
CREATE SCHEMA IF NOT EXISTS aura_backup;
DO $$
BEGIN
  -- Supabase roles: keep the backups away from the public REST API.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL ON SCHEMA aura_backup FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON SCHEMA aura_backup FROM authenticated'; END IF;
END $$;

CREATE TABLE aura_backup._bak_procurement_requests_20261202   AS SELECT * FROM procurement_requests   WHERE id IN (SELECT id FROM cl_requests);
CREATE TABLE aura_backup._bak_purchase_orders_20261202        AS SELECT * FROM purchase_orders        WHERE id IN (SELECT id FROM cl_pos);
CREATE TABLE aura_backup._bak_po_lines_20261202               AS SELECT * FROM po_lines               WHERE id IN (SELECT id FROM cl_lines);
CREATE TABLE aura_backup._bak_goods_receipts_20261202         AS SELECT * FROM goods_receipts         WHERE id IN (SELECT id FROM cl_receipts);
CREATE TABLE aura_backup._bak_vendor_quotes_20261202          AS SELECT * FROM vendor_quotes          WHERE request_id IN (SELECT id FROM cl_requests);
CREATE TABLE aura_backup._bak_vendor_ai_scores_20261202       AS SELECT * FROM vendor_ai_scores       WHERE request_id IN (SELECT id FROM cl_requests);
CREATE TABLE aura_backup._bak_procurement_shortlists_20261202 AS SELECT * FROM procurement_shortlists WHERE request_id IN (SELECT id FROM cl_requests);
CREATE TABLE aura_backup._bak_po_dispatch_attempts_20261202   AS SELECT * FROM po_dispatch_attempts   WHERE po_id IN (SELECT id FROM cl_pos);
CREATE TABLE aura_backup._bak_vendor_responses_20261202       AS SELECT * FROM vendor_responses       WHERE po_id IN (SELECT id FROM cl_pos);
CREATE TABLE aura_backup._bak_inventory_20261202              AS SELECT * FROM inventory              WHERE id IN (SELECT id FROM cl_inventory);
CREATE TABLE aura_backup._bak_vendor_evaluations_20261202     AS SELECT * FROM vendor_evaluations     WHERE id IN (SELECT id FROM cl_evaluations);
CREATE TABLE aura_backup._bak_vendors_20261202                AS SELECT * FROM vendors                WHERE id IN (SELECT id FROM cl_vendors);
CREATE TABLE aura_backup._bak_audit_log_20261202              AS SELECT * FROM audit_log              WHERE entity_id IN (SELECT id FROM cl_entity_ids);

-- ---- delete, children before parents (foreign-key-safe order) ---------------
DELETE FROM audit_log              WHERE entity_id IN (SELECT id FROM cl_entity_ids);
DELETE FROM inventory              WHERE id IN (SELECT id FROM cl_inventory);       -- references goods_receipts
DELETE FROM goods_receipts         WHERE id IN (SELECT id FROM cl_receipts);        -- references po_lines / purchase_orders
DELETE FROM vendor_responses       WHERE po_id IN (SELECT id FROM cl_pos);
DELETE FROM po_dispatch_attempts   WHERE po_id IN (SELECT id FROM cl_pos);
DELETE FROM po_lines               WHERE id IN (SELECT id FROM cl_lines);
DELETE FROM purchase_orders        WHERE id IN (SELECT id FROM cl_pos);             -- references procurement_requests
DELETE FROM procurement_shortlists WHERE request_id IN (SELECT id FROM cl_requests);
DELETE FROM vendor_ai_scores       WHERE request_id IN (SELECT id FROM cl_requests);
DELETE FROM vendor_quotes          WHERE request_id IN (SELECT id FROM cl_requests);
DELETE FROM procurement_requests   WHERE id IN (SELECT id FROM cl_requests);
DELETE FROM vendor_evaluations     WHERE id IN (SELECT id FROM cl_evaluations);     -- references vendors
DELETE FROM vendors                WHERE id IN (SELECT id FROM cl_vendors);         -- last: everything above may reference it

-- ---- verify: everything backed up is gone, nothing else touched -------------
DO $$
DECLARE left_over bigint;
BEGIN
  SELECT (SELECT count(*) FROM procurement_requests WHERE id IN (SELECT id FROM cl_requests))
       + (SELECT count(*) FROM purchase_orders WHERE id IN (SELECT id FROM cl_pos))
       + (SELECT count(*) FROM po_lines WHERE id IN (SELECT id FROM cl_lines))
       + (SELECT count(*) FROM goods_receipts WHERE id IN (SELECT id FROM cl_receipts))
       + (SELECT count(*) FROM inventory WHERE id IN (SELECT id FROM cl_inventory))
       + (SELECT count(*) FROM audit_log WHERE entity_id IN (SELECT id FROM cl_entity_ids))
       + (SELECT count(*) FROM vendor_evaluations WHERE id IN (SELECT id FROM cl_evaluations))
       + (SELECT count(*) FROM vendors WHERE id IN (SELECT id FROM cl_vendors))
    INTO left_over;
  IF left_over > 0 THEN
    RAISE EXCEPTION 'Cleanup check failed (% old rows still present); everything is rolled back.', left_over;
  END IF;
END $$;

COMMIT;

-- Result: what was backed up (and deleted).
SELECT 'procurement_requests' AS table_name, count(*) AS rows_backed_up_and_deleted FROM aura_backup._bak_procurement_requests_20261202
UNION ALL SELECT 'purchase_orders',        count(*) FROM aura_backup._bak_purchase_orders_20261202
UNION ALL SELECT 'po_lines',               count(*) FROM aura_backup._bak_po_lines_20261202
UNION ALL SELECT 'goods_receipts',         count(*) FROM aura_backup._bak_goods_receipts_20261202
UNION ALL SELECT 'vendor_quotes',          count(*) FROM aura_backup._bak_vendor_quotes_20261202
UNION ALL SELECT 'vendor_ai_scores',       count(*) FROM aura_backup._bak_vendor_ai_scores_20261202
UNION ALL SELECT 'procurement_shortlists', count(*) FROM aura_backup._bak_procurement_shortlists_20261202
UNION ALL SELECT 'po_dispatch_attempts',   count(*) FROM aura_backup._bak_po_dispatch_attempts_20261202
UNION ALL SELECT 'vendor_responses',       count(*) FROM aura_backup._bak_vendor_responses_20261202
UNION ALL SELECT 'inventory',              count(*) FROM aura_backup._bak_inventory_20261202
UNION ALL SELECT 'vendor_evaluations',     count(*) FROM aura_backup._bak_vendor_evaluations_20261202
UNION ALL SELECT 'vendors',                count(*) FROM aura_backup._bak_vendors_20261202
UNION ALL SELECT 'audit_log',              count(*) FROM aura_backup._bak_audit_log_20261202;
