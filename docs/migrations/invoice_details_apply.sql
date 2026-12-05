-- =============================================================================
-- AURA ERP · Invoice (OCR) module: more details from the bill: APPLY
-- For: Supabase SQL Editor (run the whole file at once). Run it AFTER invoice_apply.sql.
--
-- Stores what the reader finds on a supplier's tax invoice besides the rows:
--   supplier (PAN, email, address, phone, name as on the bill), Bill To, Ship To, place of supply,
--   payment terms, CGST / SGST / IGST / round-off, the supplier's bank details, which AI read the bill,
--   and per row: unit and GST %.
--
-- * One transaction: either every change applies, or none does.
-- * Touches ONLY invoices and invoice_line_items (the OCR module's own tables).
--   Procurement tables (purchase_orders, po_lines, goods_receipts ...) are not touched in any way.
-- * Additive only: new EMPTY columns. No existing column or value changes. Old invoices simply show nothing there.
-- * Stops with a clear error, changing nothing, if it was already applied.
-- Undo: invoice_details_rollback.sql
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'payment_terms') THEN
    RAISE EXCEPTION 'Invoice detail columns look already applied (invoices.payment_terms exists). Nothing was changed.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'purchase_order_id') THEN
    RAISE EXCEPTION 'Run invoice_apply.sql first (invoices.purchase_order_id is missing). Nothing was changed.';
  END IF;
END $$;

-- Supplier as printed on the bill (a copy of what the bill says, so the invoice stays readable even if the supplier record changes later)
ALTER TABLE invoices ADD COLUMN supplier_name_on_bill text NULL;
ALTER TABLE invoices ADD COLUMN supplier_pan text NULL;
ALTER TABLE invoices ADD COLUMN supplier_address text NULL;
ALTER TABLE invoices ADD COLUMN supplier_phone text NULL;
ALTER TABLE invoices ADD COLUMN supplier_email text NULL;

-- Buyer and delivery
ALTER TABLE invoices ADD COLUMN bill_to_name text NULL;
ALTER TABLE invoices ADD COLUMN bill_to_address text NULL;
ALTER TABLE invoices ADD COLUMN bill_to_gstin text NULL;
ALTER TABLE invoices ADD COLUMN ship_to_name text NULL;
ALTER TABLE invoices ADD COLUMN ship_to_address text NULL;
ALTER TABLE invoices ADD COLUMN place_of_supply text NULL;

-- Payment and tax
ALTER TABLE invoices ADD COLUMN payment_terms text NULL;            -- e.g. "Net 30 days"
ALTER TABLE invoices ADD COLUMN cgst_total numeric(12,2) NULL;
ALTER TABLE invoices ADD COLUMN sgst_total numeric(12,2) NULL;
ALTER TABLE invoices ADD COLUMN igst_total numeric(12,2) NULL;
ALTER TABLE invoices ADD COLUMN round_off numeric(12,2) NULL;

-- Where the supplier wants to be paid (needed later by Accounts to pay the bill)
ALTER TABLE invoices ADD COLUMN bank_name text NULL;
ALTER TABLE invoices ADD COLUMN bank_account_name text NULL;
ALTER TABLE invoices ADD COLUMN bank_account_no text NULL;
ALTER TABLE invoices ADD COLUMN bank_ifsc text NULL;

-- Which AI read the bill (for the audit trail)
ALTER TABLE invoices ADD COLUMN reader_name text NULL;

-- Per row
ALTER TABLE invoice_line_items ADD COLUMN unit text NULL;
ALTER TABLE invoice_line_items ADD COLUMN gst_rate numeric(5,2) NULL;

COMMIT;

-- Verify afterwards (read-only): should return 20 rows
-- SELECT count(*) FROM information_schema.columns
--  WHERE table_schema='public' AND table_name='invoices'
--    AND column_name IN ('supplier_name_on_bill','supplier_pan','supplier_address','supplier_phone','supplier_email',
--      'bill_to_name','bill_to_address','bill_to_gstin','ship_to_name','ship_to_address','place_of_supply','payment_terms',
--      'cgst_total','sgst_total','igst_total','round_off','bank_name','bank_account_name','bank_account_no','bank_ifsc','reader_name');