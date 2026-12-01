-- =============================================================================
-- AURA ERP · RESTORE the old procurement test data removed by
-- cleanup_old_data_apply.sql (from the aura_backup._bak_*_20261202 tables).
-- For: Supabase SQL Editor (run the whole file). NOT RUN by procurement.
--
-- * One transaction: all or nothing.
-- * Stops, changing nothing, if a backup is missing or if any id,
--   request_number, po_number or inventory sku already exists again.
-- * Copies only the columns that exist in both the backup and the live table,
--   and never writes generated columns (po_lines.line_total,
--   vendor_evaluations.overall_rating).
-- * Keeps the backup tables. Drop the aura_backup schema yourself when sure.
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

DO $$
DECLARE
  t text; n bigint; problems text := '';
  -- parents first: vendors are referenced by everything below
  tables text[] := ARRAY['vendors', 'vendor_evaluations',
                         'procurement_requests', 'vendor_quotes', 'vendor_ai_scores', 'procurement_shortlists',
                         'purchase_orders', 'po_lines', 'goods_receipts', 'po_dispatch_attempts', 'vendor_responses',
                         'inventory', 'audit_log'];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass(format('aura_backup.%I', '_bak_' || t || '_20261202')) IS NULL THEN
      RAISE EXCEPTION 'Restore stopped, nothing was changed: backup table aura_backup._bak_%_20261202 is missing.', t;
    END IF;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE id IN (SELECT id FROM aura_backup.%I)', t, '_bak_' || t || '_20261202') INTO n;
    IF n > 0 THEN problems := problems || format(E'\n  - %s: %s id(s) already exist', t, n); END IF;
  END LOOP;

  SELECT count(*) INTO n FROM procurement_requests WHERE request_number IN (SELECT request_number FROM aura_backup._bak_procurement_requests_20261202);
  IF n > 0 THEN problems := problems || format(E'\n  - procurement_requests: %s request_number(s) are in use again', n); END IF;
  SELECT count(*) INTO n FROM purchase_orders WHERE po_number IN (SELECT po_number FROM aura_backup._bak_purchase_orders_20261202);
  IF n > 0 THEN problems := problems || format(E'\n  - purchase_orders: %s po_number(s) are in use again', n); END IF;
  SELECT count(*) INTO n FROM inventory WHERE sku IN (SELECT sku FROM aura_backup._bak_inventory_20261202);
  IF n > 0 THEN problems := problems || format(E'\n  - inventory: %s sku(s) are in use again', n); END IF;

  IF problems <> '' THEN
    RAISE EXCEPTION E'Restore stopped, nothing was changed:%', problems;
  END IF;

  -- Parents before children (foreign-key-safe order).
  FOREACH t IN ARRAY tables LOOP
    EXECUTE (
      SELECT format('INSERT INTO public.%I (%s) SELECT %s FROM aura_backup.%I',
                    t, string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position),
                    string_agg(quote_ident(c.column_name), ', ' ORDER BY c.ordinal_position), '_bak_' || t || '_20261202')
      FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.table_name = t AND c.is_generated = 'NEVER'
        AND EXISTS (SELECT 1 FROM information_schema.columns b
                    WHERE b.table_schema = 'aura_backup' AND b.table_name = '_bak_' || t || '_20261202' AND b.column_name = c.column_name)
    );
  END LOOP;
END $$;

COMMIT;
