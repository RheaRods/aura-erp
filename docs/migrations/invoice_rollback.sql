-- =============================================================================
-- AURA ERP · Invoice (OCR) module: ROLLBACK of invoice_apply.sql
-- WARNING: this DELETES the new columns together with the data stored in them.
-- Only run it if the team asks you to. One transaction.
-- =============================================================================
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM invoice_line_items WHERE quantity <> trunc(quantity)) THEN
    RAISE EXCEPTION 'Some quantities have decimals (e.g. 0.5), so quantity cannot go back to integer. Nothing was changed.';
  END IF;
END $$;

ALTER TABLE invoice_line_items DROP CONSTRAINT IF EXISTS invoice_line_items_match_status_check;
ALTER TABLE invoice_line_items DROP CONSTRAINT IF EXISTS invoice_line_items_po_line_id_fkey;
DROP INDEX IF EXISTS invoice_line_items_po_line_id_idx;
ALTER TABLE invoice_line_items
  DROP COLUMN IF EXISTS item_name, DROP COLUMN IF EXISTS hsn_code, DROP COLUMN IF EXISTS line_number,
  DROP COLUMN IF EXISTS amount, DROP COLUMN IF EXISTS confidence, DROP COLUMN IF EXISTS needs_review,
  DROP COLUMN IF EXISTS auto_fixed, DROP COLUMN IF EXISTS fix_note, DROP COLUMN IF EXISTS po_line_id,
  DROP COLUMN IF EXISTS po_quantity, DROP COLUMN IF EXISTS received_quantity, DROP COLUMN IF EXISTS po_rate,
  DROP COLUMN IF EXISTS match_status, DROP COLUMN IF EXISTS match_note;
ALTER TABLE invoice_line_items ALTER COLUMN quantity TYPE integer USING quantity::integer;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_match_status_check;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_payment_status_check;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_purchase_order_id_fkey;
DROP INDEX IF EXISTS invoices_purchase_order_id_idx;
ALTER TABLE invoices
  DROP COLUMN IF EXISTS purchase_order_id, DROP COLUMN IF EXISTS po_number_on_bill, DROP COLUMN IF EXISTS due_date,
  DROP COLUMN IF EXISTS supplier_gstin, DROP COLUMN IF EXISTS payment_mode, DROP COLUMN IF EXISTS subtotal,
  DROP COLUMN IF EXISTS discount_total, DROP COLUMN IF EXISTS tax_total, DROP COLUMN IF EXISTS grand_total,
  DROP COLUMN IF EXISTS totals_verified, DROP COLUMN IF EXISTS match_status, DROP COLUMN IF EXISTS matched_at,
  DROP COLUMN IF EXISTS match_note, DROP COLUMN IF EXISTS payment_status;

COMMIT;
