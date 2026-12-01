# Procurement rebuild: Phase plan

Spec: `PROCUREMENT_BRIEF.md`. Findings: `PROCUREMENT_AUDIT.md`. Live schema: `docs/schema/*.csv` (plus `docs/schema/live_schema.md` once `schema:dump-docs` has run). Branch: `procurement-rebuild`.

**Rules for every phase**
- Flow is always React → `lib/api.js` → Laravel (`/api/procurement`) → DB / `/agents` → Laravel → React.
- **Exact live table and column names only.**
- **No writes to the shared Supabase schema:** every schema change is a *proposal* for the DB owner, collected in the Phase 1 proposal packet.
- Calculations live in Laravel; agents only reason and write language.
- Every step works manually, through the same endpoint the AI path uses.
- Every action is logged to `audit_log`.

## Phase 0: Cleanup and skeleton ✅ (this commit)

- Old procurement frontend removed (direct Supabase queries and RPCs).
- `lib/api.js` and `modules/procurement/api/procurementApi.js` added.
- `ProcurementPage` with 6 empty sub-tabs.
- `php artisan schema:dump-docs` (read-only) added.
- `frontend/dist` untracked.

## Login and user identity (cross-cutting, owned by a teammate)

The login is a **shared, app-wide module owned by a teammate**: Laravel Sanctum token auth on the existing **`users`** table (`user_id integer`, `name`, `email`, `password_hash`, `role` enum, `created_at`). **This is pending team confirmation.** Procurement doesn't build its own login. It consumes `auth()->user()` and the token that `lib/api.js` sends.

What this means for procurement:

| Item | Detail |
|---|---|
| Today | Procurement user columns are **uuid → `user_profiles.id`**: `procurement_requests.requested_by` / `approved_by`, `purchase_orders.created_by` / `approved_by`, `goods_receipts.received_by` (**NOT NULL**), `vendor_quotes.quoted_by`, `vendor_evaluations.evaluated_by`, `audit_log.user_id`. |
| If `users` is confirmed | These can't hold `users.user_id` (integer). **Phase 1 may need integer user columns** (proposal; names to agree with the DB owner), e.g. `requested_by_user_id`, `approved_by_user_id`, `created_by_user_id`, `received_by_user_id` → `users.user_id`, plus an integer actor column on `audit_log`. `goods_receipts.received_by` would need to become nullable. |
| Laravel `User` model | Must map the live table: `$table = 'users'`, `$primaryKey = 'user_id'`, `getAuthPassword()` → `password_hash`, no `updated_at`. The stock `app/Models/User.php` doesn't match the live table yet. |
| Sanctum | Needs a `personal_access_tokens` table (proposal for the owner; owned by the login module). |
| Roles | `approval_thresholds.role` is text (`buyer`/`manager`/`admin` in old data) while `users.role` is an enum (values unknown until the dump). A role mapping is needed. |
| Until then | The frontend keeps the Supabase-session `CurrentUserContext` plus the dev "Acting as" switcher. `api.js` already sends whatever token the context provides. |

## Phase 1: Foundations and read-only data

| Area | Work |
|---|---|
| Schema truth | Fill `backend/.env` (`DB_CONNECTION=pgsql`, Supabase pooler host, `DB_SSLMODE=require`). Run `php artisan schema:dump-docs` → commit `docs/schema/live_schema.md`. Resolve the audit's unknowns: CHECK constraints (`purchase_orders.status`, `procurement_requests.priority`, `audit_log.entity_type`), column defaults (**`purchase_orders.created_via` NOT NULL**), enum values (`suppliers.source`, `supplier_products.product_match_score`, `users.role`), and whether `approve_po` / `reject_po` / `record_goods_receipt` exist. |
| Auth hookup | Integrate the teammate's Sanctum login once confirmed: `auth:sanctum` on all `/api/procurement` routes, `GET /api/me`, a Policy reading role + `approval_thresholds.max_amount`. Decide the user-column question above. |
| Models | Eloquent models with live names: `Supplier` (`suppliers`, PK `supplier_id`), `ItemMaster` (`item_master`, PK `product_id`), `SupplierProduct` (`supplier_products`), `SupplierOrderHistory` (`supplier_order_history`, PK `history_id`), `ProcurementRequest`, `PurchaseOrder`, `PoLine` (`po_lines`), `GoodsReceipt`, `ApprovalThreshold`, `AuditLog` (`audit_log`), `AiRecommendation`, `DemandForecast`. Read-only on teammates' tables. |
| Constants | `PurchaseOrderStatus`: `draft, pending_approval, approved, sent, confirmed, declined, dispatched, out_for_delivery, delivered, cancelled` (`purchase_orders.status` is text). `created_via` values to confirm from the dump. |
| Services | `AuditLogger` (writes `audit_log`: `user_id`, `action`, `entity_type`, `entity_id`, `old_values`, `new_values`). `AgentsClient` with a `GET /health` check (for the "AI unavailable, continue manually" banner). |
| Endpoints | `GET /api/procurement/suppliers` (`suppliers` + aggregates from `supplier_order_history`), `GET /api/procurement/products` (`item_master`) |
| Frontend | **Suppliers** tab: read-only list. CORS for the Vite origin. |
| Proposal packet | One document for the DB owner with every schema addition from the audit: `purchase_orders.supplier_id` (int → `suppliers`), `procurement_requests.product_id` / `supplier_id` (int), `po_lines.product_id` (int → `item_master`), a source field on requests, `po_dispatch_attempts`, `vendor_responses`, delivery-review fields, the top-3 shortlist, int ↔ uuid PO link fixes, user columns, and the `created_via` default. |
| Exit | The live schema is documented; the Suppliers tab shows live `suppliers` through Laravel; the proposal packet has been sent. |

## Phase 2: Requests and reorder signal (flow step 1)

| Area | Work |
|---|---|
| Signal sources | Scheduled `ReorderScanJob`: Tanvi's `ai_recommendations` (`product_id`, `recommend_qty`, `priority`, `reason`, `status`) and `demand_forecast` (`product_id`, `recommend_reorder_qty`, `predicted_stockout_days`). **Fallback:** stock below `item_master.reorder_level`. The current-stock source is still to decide with the inventory owner (`stock_ledger.current_stock` latest per `product_id`, or the sum of `inventory_batches.quantity_available`). |
| Writes | `procurement_requests`: `request_number`, `title`, `product_name`, `quantity`, `priority`, `reason`, `required_date`, `status`, `requested_by` (+ proposed `product_id`). The request number is generated server-side, without races. |
| Manual form | Create a request: a product dropdown from `item_master`, plus qty, `priority`, `reason`, `required_date`. Same endpoint as the scheduler path. |
| Endpoints | `GET/POST /api/procurement/requests`, `GET /requests/{id}` |
| Frontend | **Requests** tab: list, create form, source badge (AI / manual) |
| Exit | Requests created both by the scheduler and by hand, both logged to `audit_log` |

## Phase 3: Vendor ranking and top-3 approval (steps 2–7)

| Area | Work |
|---|---|
| Candidates | `supplier_products` where `product_id` = the request's product → `suppliers`. If none, call Akancha's search API (contract to agree). |
| Code scores (`ScoringService`) | Price: `supplier_products.quoted_price`. Lead time: average of `actual_delivery_date − promised_delivery_date` (`delay_days`) plus distance from Varca via `suppliers.latitude/longitude`. On-time %: `on_time`. Quality issue rate: `quality_issue`. Composite score and **confidence** computed in code. |
| Agents | **Supplier Performance** (red/green flags with reasons from `supplier_order_history` and review comments) and **Vendor Selection** (top 3 with rationale; explains the confidence). Called by Laravel. If `/health` fails, the manual form opens instead. |
| Manual form | Pick and order the top 3 with notes; edit the AI list before saving |
| Approval | Manager approves or rejects the top-3 list once (with comment); `approval_thresholds` checked server-side |
| Writes | Top-3 shortlist (proposed table), `audit_log` |
| Frontend | **Vendor Ranking** tab: product, optimal qty, top 3, unit price, expected delivery, confidence, flags, decision timeline |
| Exit | AI and manual paths both produce an approved top 3 |

## Phase 4: Purchase orders and dispatch (steps 8–13)

| Area | Work |
|---|---|
| Draft PO | Auto-created for vendor #1 after approval: `purchase_orders` (`po_number`, `status='draft'`, `total_amount`, `order_date`, `expected_delivery`, `created_by`, `created_via`, proposed `supplier_id`) plus `po_lines` (`line_number`, `item_description`, `quantity`, `unit_price`, proposed `product_id`). Realtime notification (Reverb). |
| Email | The Email agent drafts the text (editable); it's sent through the store's **Gmail API** with signed Laravel **Confirm / Decline** links. Option to "Mark as sent (sent outside system)". |
| Waiting | Timeout by `procurement_requests.priority`: urgent 1 h, normal 3 h, low 6 h (map `low/medium/high/urgent` to these). **Business hours only, 9 AM–8 PM, configurable.** Reminder at the halfway point; no reply counts as a decline. |
| Replies | Button → handled directly (`confirmed` / `declined`). A typed Gmail reply is classified by the Email agent. Counter-offer or partial qty → `vendor_responses` (proposed) → escalate to the manager. |
| Fallback | Decline or timeout → PO for vendor #2, then #3. Auto-send **only if** the total is within `approval_thresholds` and ≤10% above the approved amount; otherwise the manager re-approves. All 3 decline → exclude them and re-run Phase 3 discovery. Tracked in `po_dispatch_attempts` (proposed). |
| Manual forms | Create/edit PO and lines; edit the email; record a vendor response; move to the next vendor or pick any vendor |
| Frontend | **Purchase Orders** tab |
| Exit | One request goes end to end through the decline-and-fallback path, both AI and manual |

## Phase 5: Deliveries, receipts and performance history (steps 14–16)

| Area | Work |
|---|---|
| Delivery status | `confirmed → dispatched → out_for_delivery → delivered` through the same signed email link, or a manager update |
| Goods receipt | `goods_receipts` (`po_id`, `po_line_id`, `quantity_received`, `quantity_accepted`, `is_over_receipt`, `received_by`, `received_date`, `notes`), in one transaction with `po_lines.received_quantity`. Delivery review: condition, damaged qty, wrong brand, manager rating, comments (proposed fields). |
| History | Write the outcome to **`supplier_order_history`** (`supplier_id`, `product_id`, `order_date`, `promised_delivery_date`, `actual_delivery_date`, `delay_days`, `on_time`, `quantity`, `unit_price`, `quality_issue`). This feeds Phase 3 next time. `po_id` stays NULL until the int ↔ uuid fix. |
| 3-way match | PO vs receipt vs Brittany's `invoices` / `invoice_line_items` (qty and `unit_cost`). **Blocked** until `invoices.po_id` (integer) can reference the uuid PO; until then, a manual link form. |
| Stock | Posting stock (`stock_ledger`, `inventory_batches`) belongs to the inventory owner. Agree on who writes it. |
| Frontend | **Deliveries & Receipts** tab |
| Exit | A receipt creates a history row that changes the next ranking |

## Phase 6: Approvals, audit and hardening (step 17 + cross-cutting)

| Area | Work |
|---|---|
| Audit | Every step logs to `audit_log`; **Approvals & Audit** tab shows pending approvals and the full decision trail per request |
| Manual mode | Check every manual form in the brief's table works with the agents switched off |
| Tests | Feature tests for scoring, thresholds, timeouts (business hours), fallback and the 10% rule |
| Retire old tables | Proposal for the owner: drop or merge `vendors`, `vendor_quotes`, `vendor_ai_scores`, `vendor_evaluations`, `inventory` once nothing reads them |
| Hosting | GitHub Pages can't run Laravel or FastAPI. Hosts are needed for PHP (with cron, a queue worker and Reverb) and Python. The React build can stay static with `VITE_API_URL`. |
| Exit | Demo with the supermarket seed data (Part 2), all 17 steps, AI and manual |

## Open decisions

1. **Login:** confirm Sanctum on `users`, and settle the uuid `user_profiles` vs integer `users` user columns (Phase 1).
2. **Allowed values:** `created_via` (and its default), the `users.role` enum, `suppliers.source`, `supplier_products.product_match_score`. All come from `schema:dump-docs`.
3. **Current-stock source** for the reorder fallback (inventory owner).
4. **Akancha's search API** contract (Phase 3).
5. **DB owner's sign-off** on the Phase 1 proposal packet.
