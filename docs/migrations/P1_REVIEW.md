# P1 schema changes: review for the DB owner

**Nothing here has been run.** These are proposals from the Procurement module. The migration files are in `backend/app/Modules/Procurement/Database/migrations/`; you decide whether and when to apply them.

**What they touch:** only procurement's own tables: `procurement_requests`, `purchase_orders`, `po_lines`, `goods_receipts`, `vendor_quotes`, `vendor_ai_scores`, `audit_log`, plus 3 new tables. Teammates' tables (`suppliers`, `item_master`, `user_profiles`) are **only referenced** by new foreign keys. Nothing in them changes.

**What they don't do:** nothing is deleted, renamed or retyped. Every change is reversible, and every new column is nullable or has a default, so existing rows and the current app keep working.

**Safety lock:** `php artisan migrate`, `migrate:*`, `db:seed` and `db:wipe` refuse to run on the shared pgsql database unless `PROCUREMENT_ALLOW_DB_SCHEMA_COMMANDS=true` is set. That lock also stops Laravel's default migrations (`users`, `cache`, `jobs`), which would otherwise collide with the existing `users` table. **To apply only these 7 files**, set the flag temporarily and run:

```
php artisan migrate --path=app/Modules/Procurement/Database/migrations
```

Then remove the flag. Don't run a plain `php artisan migrate`.

**Or, in the Supabase SQL Editor** (no Laravel needed): run **`docs/migrations/P1_apply.sql`**. It holds the same 7 migrations as plain SQL, in one transaction, with a preflight that stops if they were already applied. **`docs/migrations/P1_rollback.sql`** undoes them, also in one transaction. The rollback refuses to run if rows already use the new values, and **it drops the new tables and columns along with their data.** Both scripts were generated from the migration files and haven't been run.

| # | File | What it does, in plain words | Why procurement needs it | Undo |
|---|---|---|---|---|
| 1 | `000001_add_supplier_and_product_refs…` | Adds an **optional number column** that points to the real supplier (`suppliers.supplier_id`) on `procurement_requests`, `purchase_orders`, `vendor_quotes` and `vendor_ai_scores`, and to the real product (`item_master.product_id`) on `procurement_requests` and `po_lines`. Each gets an index. You **can't delete a supplier/product** that a procurement record still points to (protects history). | Today procurement points to the old `vendors` table and stores product names as free text. These columns let it use the master tables. | Drops the new columns, keys and indexes. |
| 2 | `000002_make_legacy_vendor_id_nullable` | Lets `vendor_id` be empty on `purchase_orders`, `vendor_quotes` and `vendor_ai_scores`. Existing values stay. | New POs are made for a `suppliers` row and have no `vendors` row. Right now they **can't be saved at all** because `vendor_id` is required. | Makes `vendor_id` required again, but only if no row has it empty (checks first). |
| 3 | `000003_create_procurement_shortlists_table` | **New table:** for each request, the top 3 suppliers (rank 1–3), a snapshot of their scores, whether AI or a person picked them, notes, and who approved the list and when. One supplier per rank, no supplier twice. | Flow steps 5–7: the manager approves the top-3 list once. | Drops the table. |
| 4 | `000004_create_po_dispatch_attempts_table` | **New table:** each time a PO is sent to a supplier: when sent, the reply deadline, when the reminder went out, and the result (pending / confirmed / declined / timeout / cancelled). | Steps 9–13: timeouts, reminders, falling back to supplier #2 and #3. | Drops the table. |
| 5 | `000005_create_vendor_responses_table` | **New table:** every supplier reply to a PO: how it came in (email button / typed email / entered by hand), the text, what it means (confirm / decline / counter-offer / partial qty / question), counter price and qty, AI confidence, and who handled it. | Step 11: counter-offers and partial quantities need to be recorded and escalated. | Drops the table. |
| 6 | `000006_add_delivery_review_to_goods_receipts` | Adds 5 **optional** columns to `goods_receipts`: `condition` (good / partially_damaged / damaged), `damaged_qty` (default 0), `wrong_brand` (default false), `rating` (1–5) and `review_comments`. | Step 15: the delivery review that feeds supplier performance and red/green flags. | Drops the 5 columns and their rules. |
| 7 | `000007_widen_status_and_audit_checks` | **Allows more values** in two existing rules, keeping every old value. `purchase_orders.status` also accepts `pending_approval, approved, confirmed, declined, dispatched, out_for_delivery, delivered`. `audit_log.entity_type` also accepts `procurement_shortlist, po_dispatch_attempt, vendor_response`. | The live rule only allows `draft, sent, partially_received, received, closed, cancelled`, so the new PO flow can't be saved. After applying, set `PROCUREMENT_PO_STATUS_CHECK=v2`. | Restores the old rules, but only if no row uses a new value (checks first). |

**Not included, on purpose:**
- **`purchase_orders.created_via`** already exists live (`text NOT NULL DEFAULT 'manual'`), so no change is needed.
- **The unused enum `purchase_order_status`** (`draft, pending_approval, approved, sent, confirmed, dispatched, delivered, rejected`): procurement keeps `status` as text plus a CHECK. Can you say who created the enum and whether it's still needed?
- **User columns** (`requested_by`, `created_by`, …) stay uuid → `user_profiles` until the shared login is decided (see `PHASE_PLAN.md`).
- **Teammates' tables:** no changes. Integer `po_id` columns in `supplier_order_history`, `invoices`, `purchase_order_items` and `inventory_batches` can't point to uuid POs, but changing them is their owners' decision.

**Questions for you:**
1. OK to add foreign keys **from** procurement tables **to** `suppliers` / `item_master` / `user_profiles`? They block deleting a supplier or product that procurement still uses.
2. Which table is the `enforce_po_approval_before_send` trigger attached to, and what does it require?
3. Can procurement **insert** delivery outcomes into `supplier_order_history` (P2), or should that go through Akancha's module?
