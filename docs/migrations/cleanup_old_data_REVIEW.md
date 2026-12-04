# Cleanup of old pharmacy / office-IT test data: review

**Nothing here has been run.** AURA ERP is a supermarket ERP. Procurement's tables still hold early test data about pharmacy items (Paracetamol, ORS sachets) and office/IT equipment (server racks, toner, A4 paper). This cleanup removes it from **procurement's own tables only**, after copying it to backup tables so it can be put back.

| File | What it is |
|---|---|
| `cleanup_old_data_apply.sql` | Part A: read-only preview. Part B: backup + delete in **one transaction** |
| `cleanup_old_data_restore.sql` | Puts everything back from the backups (one transaction) |

## How to run (Supabase SQL Editor)

1. Select **only PART A – PREVIEW** and run it. It lists every row that will go (below is what it showed on 2026-12-02).
2. Run the **whole file**. The last result shows how many rows were backed up and deleted per table.
3. If anything goes wrong, nothing is changed: every check runs before the first delete, and it's all one transaction.

## What will be removed (preview, read-only, 2026-12-02)

| Table | Rows | What |
|---|---|---|
| `procurement_requests` | 5 | PR-2026-0001 Q3 Office Supplies · 0002 Server Rack Equipment · 0003 Paracetamol 500mg · 0004 Toner Cartridge HP 26X · 0005 ORS Sachets |
| `purchase_orders` | 4 | PO-2026-0001 … 0004 (old vendors Acme / BrightWave / Pinnacle) |
| `po_lines` | 6 | A4 paper, toner, 42U server rack, cable kit, "New Server Rack Equipment", "item components" |
| `goods_receipts` | 2 | the A4 paper and toner receipts on PO-2026-0001 |
| `vendor_ai_scores` | 5 | old AI scoring run for PR-2026-0002 |
| `vendor_quotes`, `procurement_shortlists`, `po_dispatch_attempts`, `vendor_responses` | 0 | nothing old in them, included for completeness |
| `inventory` (procurement's legacy stock table) | 4 | A4-REAM-500, TONER-HP-26X, SKU-TEST-1 Paracetamol, SKU-TEST-2 ORS |
| `vendor_evaluations` (legacy) | 2 | Acme Industrial Supply (2026-08-15), Pinnacle Components Ltd (2026-08-20) |
| `vendors` (legacy) | 6 | Acme Industrial Supply, Pinnacle Components Ltd, Sterling Logistics Co, BrightWave Electronics, GreenLeaf Packaging, Fortress Security Systems (US office/IT; procurement now uses `suppliers`) |
| `audit_log` | 11 | 8 `AI_EVALUATION_RUN` + 3 `CREATE` (one is the Acme vendor's), only rows about the items above |

**Why `inventory` is included even though it wasn't on the list:** two of its rows point at the old goods receipts (`last_receipt_id`). The receipts can't be deleted while that link exists, and all 4 of its rows are pharmacy/IT test data anyway.

Rows are picked by their **exact ids**, plus anything that hangs off them, so supermarket rows added later are never touched.

## Safety built in

| Check | What happens |
|---|---|
| **Other modules point at these rows** | The script looks up every foreign key **from any other table** into these tables, e.g. Brittany's new `invoices.purchase_order_id` and `invoice_line_items.po_line_id` (both `ON DELETE RESTRICT`). If any such row exists, it **stops before changing anything**, with a list like "2 row(s) in invoices.purchase_order_id point at old purchase_orders". Today there are 0. |
| Run twice | Stops if the 2026-12-02 backups already exist |
| Nothing left to delete | Stops |
| Backups | `aura_backup._bak_<table>_20261202`, in a **separate schema**, with access revoked for the `anon` / `authenticated` API roles, so the test data isn't readable through Supabase's public REST API |
| Old vendors still in use | Stops if any procurement row that is **not** being removed (a request, PO, quote or score) still points at one of the 6 old vendors. Today there are 0. |
| Order | Children before parents: audit_log → inventory → goods_receipts → vendor_responses / po_dispatch_attempts → po_lines → purchase_orders → shortlists / ai_scores / quotes → procurement_requests → vendor_evaluations → vendors |
| After deleting | Verifies none of the old rows remain, else rolls everything back |
| Locks | 10 s lock timeout, so it never hangs behind the running app |

**Restore:** `cleanup_old_data_restore.sql` puts the rows back in parent-before-child order (vendors first), copying only columns that still exist and never the computed `po_lines.line_total` / `vendor_evaluations.overall_rating`. It stops if an id, request number, PO number or SKU is already in use again. New supermarket requests will reuse numbers like PR-2026-0001, so restore may refuse after real work has started; that's on purpose.

## Legacy vendors (decided 2026-12-02)

The 6 US office/IT vendors in `vendors` and their 2 `vendor_evaluations` **are included** in this cleanup, with the same backup and one-transaction approach. The empty legacy *tables* themselves (`vendors`, `vendor_evaluations`, `vendor_quotes`, `vendor_ai_scores`, `inventory`) stay for now; dropping them is a separate P6 step once no code reads them.

## Teammates' tables: checked read-only, nothing changed

| Table | Owner | Pharmacy / IT rows found |
|---|---|---|
| `item_master` | Inventory | **None.** 50 products, all supermarket categories (Snacks 9, Groceries 8, Beverages 7, Grains 6, Dairy & Bakery 6, Household 6, Personal Care 5, Confectionery 3); no pharmacy/IT name or category matches |
| `suppliers`, `supplier_products`, `supplier_order_history` | Akancha | Empty |
| `invoices`, `invoice_line_items` | Brittany | Empty |
| `ai_recommendations`, `inventory_opportunities` | Tanvi | Empty |
| `purchase_order_items` | n/a | Empty |
| `inventory_batches` (52 rows), `stock_ledger` (10,608 rows) | Inventory | Not keyword-scanned row by row. They reference `item_master` products, which are all supermarket items |

Searched for: paracetamol, ORS, medic*, pharma*, tablet, capsule, syrup, strip, ointment, antibiotic, dolo, crocin, cetirizine, toner, server, A4 paper, cable, printer, laptop, keyboard, router, office.

## Also noticed

Brittany's invoice module now links to procurement directly: `invoices.purchase_order_id` (uuid → `purchase_orders`) and `invoice_line_items.po_line_id` (uuid → `po_lines`), with `po_quantity`, `po_rate` and `match_status`. That replaces the old integer `po_id` link for invoice matching (P6).
