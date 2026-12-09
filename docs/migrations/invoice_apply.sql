-- =============================================================================
-- AURA ERP · Invoice (OCR) module: schema changes for the 3-way match: APPLY
-- For: Supabase SQL Editor (run the whole file at once). Run it AFTER P1_apply.sql.
--
-- * One transaction: either every change applies, or none does.
-- * Touches ONLY the invoice tables: invoices, invoice_line_items.
--   purchase_orders / po_lines are referenced by new foreign keys, never modified.
-- * Additive. The ONE change to an existing column: invoice_line_items.quantity
--   goes from integer to numeric(12,3) so that 0.5 kg or 1.250 can be stored.
--   Every existing value stays exactly the same.
-- * Stops with a clear error, changing nothing, if it was already applied.
-- Undo: invoice_rollback.sql
-- =============================================================================

BEGIN;

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '120s';

-- Preflight
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'purchase_order_id') THEN
    RAISE EXCEPTION 'Invoice changes look already applied (invoices.purchase_order_id exists). Nothing was changed.';
  END IF;
  IF to_regclass('public.invoices') IS NULL OR to_regclass('public.invoice_line_items') IS NULL
     OR to_regclass('public.purchase_orders') IS NULL OR to_regclass('public.po_lines') IS NULL THEN
    RAISE EXCEPTION 'Expected tables invoices / invoice_line_items / purchase_orders / po_lines are missing. Nothing was changed.';
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 1. invoices: link to the PO + the details read from the bill + match and payment state
-- -----------------------------------------------------------------------------
ALTER TABLE invoices ADD COLUMN purchase_order_id uuid NULL;
ALTER TABLE invoices ADD CONSTRAINT invoices_purchase_order_id_fkey
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders (id) ON DELETE RESTRICT;
CREATE INDEX invoices_purchase_order_id_idx ON invoices (purchase_order_id);

ALTER TABLE invoices ADD COLUMN po_number_on_bill text NULL;       -- PO number as printed on the bill (if any)
ALTER TABLE invoices ADD COLUMN due_date date NULL;
ALTER TABLE invoices ADD COLUMN supplier_gstin text NULL;
ALTER TABLE invoices ADD COLUMN payment_mode text NULL;
ALTER TABLE invoices ADD COLUMN subtotal numeric(12,2) NULL;       -- before discount and tax
ALTER TABLE invoices ADD COLUMN discount_total numeric(12,2) NULL;
ALTER TABLE invoices ADD COLUMN tax_total numeric(12,2) NULL;
ALTER TABLE invoices ADD COLUMN grand_total numeric(12,2) NULL;    -- the total PRINTED on the bill (total_amount stays the sum of the rows)
ALTER TABLE invoices ADD COLUMN totals_verified boolean NOT NULL DEFAULT false;

ALTER TABLE invoices ADD COLUMN match_status text NOT NULL DEFAULT 'not_matched';
ALTER TABLE invoices ADD COLUMN matched_at timestamptz NULL;
ALTER TABLE invoices ADD COLUMN match_note text NULL;
ALTER TABLE invoices ADD COLUMN payment_status text NOT NULL DEFAULT 'processing';
ALTER TABLE invoices ADD CONSTRAINT invoices_match_status_check
  CHECK (match_status IN ('not_matched', 'matched', 'mismatch', 'needs_review'));
ALTER TABLE invoices ADD CONSTRAINT invoices_payment_status_check
  CHECK (payment_status IN ('processing', 'pending', 'paid', 'rejected'));   -- "Overdue" is worked out from due_date, not stored

-- -----------------------------------------------------------------------------
-- 2. invoice_line_items: what the bill says per row + link to the PO line + match result
-- -----------------------------------------------------------------------------
ALTER TABLE invoice_line_items ALTER COLUMN quantity TYPE numeric(12,3);   -- was integer; values are unchanged

ALTER TABLE invoice_line_items ADD COLUMN item_name text NULL;     -- product name as written on the bill
ALTER TABLE invoice_line_items ADD COLUMN hsn_code text NULL;
ALTER TABLE invoice_line_items ADD COLUMN line_number integer NULL;
ALTER TABLE invoice_line_items ADD COLUMN amount numeric(12,2) NULL;
ALTER TABLE invoice_line_items ADD COLUMN confidence numeric(4,3) NULL;
ALTER TABLE invoice_line_items ADD COLUMN needs_review boolean NOT NULL DEFAULT false;
ALTER TABLE invoice_line_items ADD COLUMN auto_fixed boolean NOT NULL DEFAULT false;
ALTER TABLE invoice_line_items ADD COLUMN fix_note text NULL;

ALTER TABLE invoice_line_items ADD COLUMN po_line_id uuid NULL;
ALTER TABLE invoice_line_items ADD CONSTRAINT invoice_line_items_po_line_id_fkey
  FOREIGN KEY (po_line_id) REFERENCES po_lines (id) ON DELETE RESTRICT;
CREATE INDEX invoice_line_items_po_line_id_idx ON invoice_line_items (po_line_id);

ALTER TABLE invoice_line_items ADD COLUMN po_quantity numeric(12,3) NULL;        -- copied from the PO line when matched
ALTER TABLE invoice_line_items ADD COLUMN received_quantity numeric(12,3) NULL;  -- total accepted in goods_receipts when matched
ALTER TABLE invoice_line_items ADD COLUMN po_rate numeric(12,2) NULL;
ALTER TABLE invoice_line_items ADD COLUMN match_status text NOT NULL DEFAULT 'not_matched';
ALTER TABLE invoice_line_items ADD COLUMN match_note text NULL;
ALTER TABLE invoice_line_items ADD CONSTRAINT invoice_line_items_match_status_check
  CHECK (match_status IN ('not_matched', 'matched', 'qty_mismatch', 'rate_mismatch', 'not_on_po', 'not_received'));

COMMIT;

-- Verify afterwards (read-only):
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name = 'invoices' AND column_name IN ('purchase_order_id', 'match_status', 'payment_status');
-- SELECT column_name, data_type FROM information_schema.columns
--  WHERE table_name = 'invoice_line_items' AND column_name IN ('quantity', 'item_name', 'po_line_id');

-- ---------------------------------------------------------------------
-- Already-installed databases: allow the 'rejected' payment status
-- (Rhea confirmed there was none; the OCR's Reject button uses it)
-- ---------------------------------------------------------------------
-- ALTER TABLE public.invoices DROP CONSTRAINT invoices_payment_status_check;
-- ALTER TABLE public.invoices ADD CONSTRAINT invoices_payment_status_check
--   CHECK (payment_status IN ('processing','pending','paid','rejected'));
