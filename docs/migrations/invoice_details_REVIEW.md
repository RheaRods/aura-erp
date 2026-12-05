# Invoice (OCR) bill details: review

Run AFTER `invoice_apply.sql`. Touches only `invoices` and `invoice_line_items`. Additive; one transaction.
Undo: `invoice_details_rollback.sql` (drops only the columns below; whatever was saved in them is lost).

## invoices (21 new columns, all empty/NULL by default)
| Column | Meaning |
|---|---|
| supplier_name_on_bill, supplier_pan, supplier_address, supplier_phone, supplier_email | the supplier as printed on the bill (supplier_gstin already exists) |
| bill_to_name, bill_to_address, bill_to_gstin | the buyer ("Bill To") |
| ship_to_name, ship_to_address, place_of_supply | delivery details |
| payment_terms | e.g. "Net 30 days" (payment_mode already exists) |
| cgst_total, sgst_total, igst_total, round_off | tax split and round-off in rupees (tax_total already exists) |
| bank_name, bank_account_name, bank_account_no, bank_ifsc | where the supplier wants to be paid (used later by Accounts) |
| reader_name | which AI read the bill (audit trail) |

## invoice_line_items (2 new columns)
| Column | Meaning |
|---|---|
| unit | unit of measure printed on the row (Nos, Kg, Ltr ...) |
| gst_rate | GST % of the row, if printed |

## Not changed
Every existing column and value. No Procurement table (purchase_orders, po_lines, goods_receipts ...) is read or modified by this file.

## Verify
```sql
SELECT count(*) FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'invoices'
   AND column_name IN ('supplier_name_on_bill','supplier_pan','supplier_address','supplier_phone','supplier_email',
     'bill_to_name','bill_to_address','bill_to_gstin','ship_to_name','ship_to_address','place_of_supply','payment_terms',
     'cgst_total','sgst_total','igst_total','round_off','bank_name','bank_account_name','bank_account_no','bank_ifsc','reader_name');
-- expected: 21
```