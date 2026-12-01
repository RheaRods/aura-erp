# P1 applied: verification (2026-12-01)

Checked **read-only** through Laravel (one READ ONLY transaction, rolled back) after the DB owner ran `P1_apply.sql`.

| Check | Result |
|---|---|
| `purchase_orders_status_check` | ✅ widened: legacy values + `pending_approval, approved, confirmed, declined, dispatched, out_for_delivery, delivered` |
| `audit_log_entity_type_check` | ✅ widened: + `procurement_shortlist, po_dispatch_attempt, vendor_response` |
| New tables | ✅ `procurement_shortlists`, `po_dispatch_attempts`, `vendor_responses` (24 constraints) |
| New columns | ✅ `supplier_id` / `product_id` on `procurement_requests`, `purchase_orders`, `po_lines`, `vendor_quotes`, `vendor_ai_scores`; review columns on `goods_receipts` |
| `vendor_id` nullable | ✅ on `purchase_orders`, `vendor_quotes`, `vendor_ai_scores` |
| `created_at` / `updated_at` on new tables | ✅ `timestamptz NOT NULL DEFAULT now()` |
| Acting user | ✅ exists in `user_profiles` (role `manager`) |
| `PROCUREMENT_PO_STATUS_CHECK` | ⚠️ was missing from `backend/.env` (read as `legacy`); added `=v2` |

Facts that shape Phase 2:

- **`trg_po_approval_before_send` ON `purchase_orders`** raises if a PO moves `draft → sent` while `approved_by IS NULL`. Every PO Phase 2 sends has `approved_by` set first.
- **`po_lines.line_total` is `GENERATED ALWAYS AS (quantity * unit_price)`**, so it must never be written. Fixed in the `PoLine` model. `vendor_evaluations.overall_rating` is generated too.
- **`approval_thresholds` has two active `manager` rows** (50,000 and 1,000,000). The code uses the highest active limit per role (1,000,000); the DB owner should confirm which is intended.
- **`suppliers`, `supplier_products` and `supplier_order_history` are empty.** Phase 2 screens work, but there are no distributors to pick until Akancha's module (or `docs/seed/supermarket_seed.sql`) adds them.
- `docs/schema/live_schema.md` was re-dumped after P1 (39 tables, 135 constraints) and now marks generated columns.
