# P6: put away the old procurement tables. Review for the DB owner

**Nothing here has been run.** Proposal from the Procurement module. Apply with **`docs/migrations/P6_apply.sql`** in the Supabase SQL Editor, and undo with **`P6_rollback.sql`**.

## What it does

Moves 3 unused tables and 6 unused functions from `public` to a new schema called `legacy`. **Nothing is deleted**, and no column or row changes. Undo moves them back.

| Moved | Why it is unused (checked 2026-12-03) |
|---|---|
| `vendors` | 0 rows. Replaced by `suppliers`. All four `vendor_id` columns that point to it are empty |
| `vendor_evaluations` | 0 rows. Replaced by `supplier_order_history` and the receipt reviews |
| `inventory` | 0 rows. Only the two old receipt functions wrote to it |
| `evaluate_vendors_for_request`, `approve_procurement_request`, `approve_po`, `reject_po`, `record_goods_receipt`, `upsert_inventory_on_receipt` | From the old app, where the browser called the database directly. No trigger uses them, and neither the Laravel backend nor the React app calls them |

In `public`, Supabase can offer those functions to the browser, which would go around the approval rules in Laravel. In `legacy` it doesn't.

## What stays

- **`vendor_quotes` and `vendor_ai_scores` stay.** The first plan listed them, but Vendor Ranking reads the quotes and saves the scores and AI analysis in `vendor_ai_scores`.
- The empty `vendor_id` columns and their foreign keys stay. Foreign keys work across schemas.
- `enforce_po_approval_before_send`, `trigger_set_updated_at`, `current_user_role` and `handle_new_user` stay: triggers, policies or the login use them.

## Before applying

1. **Ask the team**, above all the Inventory owner: does anyone plan to use a table called `inventory`?
2. Run the first block of `P6_apply.sql` alone. All numbers must be 0. The script also checks this itself and stops if not.
