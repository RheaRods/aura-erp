# Invoice (OCR) schema changes: review

Run AFTER P1_apply.sql. Touches only `invoices` and `invoice_line_items`. Additive; one transaction.

## invoices (new columns)
| Column | Meaning |
|---|---|
| purchase_order_id (uuid -> purchase_orders.id) | which PO this invoice belongs to (picked from a dropdown) |
| po_number_on_bill | PO number as printed on the bill, if any |
| due_date, supplier_gstin, payment_mode | read from the bill |
| subtotal, discount_total, tax_total, grand_total | the bill's own totals (grand_total = printed total) |
| totals_verified | true when the rows add up to the printed total |
| match_status | not_matched / matched / mismatch / needs_review (result of the 3-way match) |
| matched_at, match_note | when it was matched, and why it failed |
| payment_status | processing / pending / paid / rejected ("overdue" is worked out from due_date; "rejected" is set by the Reject button, with the reason in match_note) |

## invoice_line_items (new columns)
| Column | Meaning |
|---|---|
| item_name, hsn_code, line_number | as written on the bill |
| amount, confidence, needs_review | line total, how sure the reader is, flagged for a human |
| auto_fixed, fix_note | a misread number was corrected automatically, and what changed |
| po_line_id (uuid -> po_lines.id) | which PO line this row belongs to |
| po_quantity, received_quantity, po_rate | copied at match time from po_lines / goods_receipts |
| match_status, match_note | matched / qty_mismatch / rate_mismatch / not_on_po / not_received |

## One change to an existing column
`invoice_line_items.quantity`: integer -> numeric(12,3), so 0.5 kg can be stored. Existing values are unchanged.

## Not changed
ocr_status (pending / extracted / validated / pushed_to_erp), supplier_id, invoice_number, invoice_date, file_path, total_amount, uploaded_at, validated_by, validated_at, po_id (the old integer column stays, unused).
