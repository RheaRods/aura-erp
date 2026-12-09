-- Undo of invoice_details_apply.sql. Drops ONLY the columns that file added. Run it only if you want them gone:
-- whatever was saved in them is lost.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE invoices
  DROP COLUMN IF EXISTS supplier_name_on_bill, DROP COLUMN IF EXISTS supplier_pan, DROP COLUMN IF EXISTS supplier_address,
  DROP COLUMN IF EXISTS supplier_phone, DROP COLUMN IF EXISTS supplier_email, DROP COLUMN IF EXISTS bill_to_name,
  DROP COLUMN IF EXISTS bill_to_address, DROP COLUMN IF EXISTS bill_to_gstin, DROP COLUMN IF EXISTS ship_to_name,
  DROP COLUMN IF EXISTS ship_to_address, DROP COLUMN IF EXISTS place_of_supply, DROP COLUMN IF EXISTS payment_terms,
  DROP COLUMN IF EXISTS cgst_total, DROP COLUMN IF EXISTS sgst_total, DROP COLUMN IF EXISTS igst_total,
  DROP COLUMN IF EXISTS round_off, DROP COLUMN IF EXISTS bank_name, DROP COLUMN IF EXISTS bank_account_name,
  DROP COLUMN IF EXISTS bank_account_no, DROP COLUMN IF EXISTS bank_ifsc, DROP COLUMN IF EXISTS reader_name;
ALTER TABLE invoice_line_items DROP COLUMN IF EXISTS unit, DROP COLUMN IF EXISTS gst_rate;
COMMIT;