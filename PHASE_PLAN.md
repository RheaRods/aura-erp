# Procurement rebuild: Phase plan

Spec: `PROCUREMENT_BRIEF.md`. Live schema (source of truth): **`docs/schema/live_schema.md`** (generated 2026-12-01 by `php artisan schema:dump-docs`). Findings: `PROCUREMENT_AUDIT.md`. Branch: `procurement-rebuild`.

**Rules for every phase**
- Flow: React → `lib/api.js` → Laravel `/api/procurement` → DB / `/agents` → Laravel → React.
- Exact live table and column names.
- **No migrations, seeders or writes against the shared Supabase DB from this side.** Schema changes are migration *files* the DB owner reviews and applies (`docs/migrations/`).
- Teammates' tables are read-only.
- Calculations live in Laravel, agents only reason.
- Every action works manually through the same endpoint, and every action writes `audit_log`.

## What the live schema changes in the plan

| # | Finding (`live_schema.md`) | Impact |
|---|---|---|
| 1 | **`purchase_orders_status_check` only allows `draft, sent, partially_received, received, closed, cancelled`** | The target statuses (`pending_approval, approved, confirmed, declined, dispatched, out_for_delivery, delivered`) are **rejected today**. P1 ships a migration file that replaces the CHECK. **P2 can't store those statuses until the DB owner applies it.** `PurchaseOrderStatus::canStore()` guards writes in the meantime. |
| 2 | An enum **`purchase_order_status`** exists (`draft, pending_approval, approved, sent, confirmed, dispatched, delivered, rejected`) but **no column uses it** | It differs from our list (no `declined` / `out_for_delivery` / `cancelled`; has `rejected`). We keep `status` as text plus a CHECK. Ask the owner who created the enum. |
| 3 | `purchase_orders.created_via` is `text NOT NULL DEFAULT 'manual'`, with no CHECK | No insert failure (the audit's worry is resolved). Values: `manual` / `ai`. (A separate enum `created_by` = `ai, human` exists; no column of mine uses it.) |
| 4 | **`enforce_po_approval_before_send`** trigger function exists | A PO probably can't move to `sent` without approval. The P2 "mark as sent" step must approve first. Confirm which table it's attached to. |
| 5 | **`approve_po`, `reject_po`, `approve_procurement_request`, `record_goods_receipt`, `evaluate_vendors_for_request` exist** (SECURITY DEFINER, built around `auth.uid()`) | Laravel connects as a DB user, so **`auth.uid()` is NULL** there. These RPCs would record no approver. **Re-implement their rules in Laravel services; don't call them.** |
| 6 | Laravel's DB user **bypasses RLS** | All authorization must live in Laravel Policies. "Read-only" on teammates' tables is enforced in code (read-only models). |
| 7 | **`audit_log_entity_type_check`** = `procurement_request, purchase_order, vendor, goods_receipt, vendor_evaluation` | New entities can't be logged under their own type. Until a widen-CHECK migration is applied, the shortlist logs as `procurement_request`, and dispatch attempts and vendor responses as `purchase_order` (with `new_values.sub_entity`). P1 ships the migration file. |
| 8 | `audit_log.user_id`, `requested_by`, `created_by`, `approved_by`, `received_by` (NOT NULL) are all **uuid → `user_profiles.id`** | The acting user must be a **`user_profiles` uuid**. `users` (`user_id integer`, `user_role` enum `admin, manager, staff`) can't be written into these columns. |
| 9 | Role values differ: `user_profiles.role` / `approval_thresholds.role` = `buyer, manager, admin`; `users.role` = `admin, manager, staff` | Map `staff` ↔ `buyer` in one place (`ActingUser`). |
| 10 | `procurement_requests` CHECKs: `status` ∈ `draft, pending, approved, rejected, fulfilled`; `priority` ∈ `low, medium, high, urgent` | Reply window (business hours): `urgent` → 1 h; `high` → 2 h; `medium` → 3 h ("Normal"); `low` → 6 h. Used from P2 (deadline on "mark as sent"); acted on by the P5 scheduler. |
| 11 | `vendor_confirmation_status` CHECK = `pending, confirmed, rejected` | A decline is stored as `rejected` here, alongside the PO status `declined`. |
| 12 | Enums: `supplier_source` = `existing, discovered`; `product_match_score` = `high, medium, low`; `po_trigger_source` = `low_stock_prediction, trend_detected, manual` | Seed uses these exact values. `po_trigger_source` is a good fit for the request's source (proposed column). |
| 13 | `delivery_tracking` has `reference_type` `purchase_order` and `delivery_status` (`ordered, confirmed, dispatched, out_for_delivery, delivered`), **but `reference_id` is integer** | Can't point at a uuid PO. Delivery status stays on `purchase_orders.status`. |
| 14 | `purchase_orders.vendor_id` is **NOT NULL → `vendors`** | Moving to `suppliers` needs `supplier_id` added **and** `vendor_id` made nullable (P1 migration file). |
| 15 | `item_master` has no stock quantity; stock lives in `stock_ledger.current_stock` / `forecast_features.current_stock` / `inventory_batches.quantity_available` | Reorder fallback needs the inventory owner to name the stock source. |
| 16 | int ↔ uuid PO links confirmed: `supplier_order_history.po_id`, `invoices.po_id`, `purchase_order_items.po_id`, `inventory_batches.purchase_order_id` are integer, without FKs | History rows keep `po_id` NULL; invoice matching is manual until the teammates fix their column. **Proposed:** a `purchase_order_id uuid` column on `supplier_order_history` (see P2 → History). |

## P1: Foundations and DB (read-only)

- **Models** (`app/Modules/Procurement/Models`), exact live names and key types:
  - Mine, uuid PKs: `ProcurementRequest`, `VendorQuote`, `VendorAiScore`, `PurchaseOrder`, `PoLine`, `GoodsReceipt`, `ApprovalThreshold`, `AuditLog`.
  - Read-only, integer PKs, save/delete blocked: `Supplier`, `ItemMaster`, `SupplierProduct`, `SupplierOrderHistory`, `AiRecommendation`, `DemandForecast`.
- **`PurchaseOrderStatus` constants:** `draft, pending_approval, approved, sent, confirmed, declined, dispatched, out_for_delivery, delivered, cancelled`, plus the live legacy set and `canStore()`.
- **`ActingUser` + middleware:** `PROCUREMENT_ACTING_USER_ID` (a `user_profiles` uuid) and `PROCUREMENT_ACTING_ROLE`. It's the single source for `requested_by` / `created_by` / `approved_by` / `received_by` / `audit_log.user_id`, and gets swapped for the teammate's Sanctum login later.
- **Services:** `AuditLogger` (writes `audit_log`) and `AgentsClient::health()` (`AGENTS_URL/health`; never throws).
- **Routes:** `GET /api/procurement/health` (DB reachable through a read-only query, plus agents health) and `GET /api/procurement/suppliers` (paginated, read-only).
- **Migration files only** (not run), plus `docs/migrations/P1_REVIEW.md` for the DB owner:
  - `supplier_id` / `product_id` columns
  - `procurement_shortlists`, `po_dispatch_attempts`, `vendor_responses`
  - delivery-review columns on `goods_receipts`
  - widen `purchase_orders_status_check` and `audit_log_entity_type_check`
  - make `purchase_orders.vendor_id` nullable
- **Seed file** `docs/seed/supermarket_seed.sql` (not run).
- **Frontend:** Suppliers tab (read-only) and a health chip.
- **Exit:** `/health` and `/suppliers` work against live data; migration files are handed to the DB owner.

## P2: Whole flow MANUALLY, end to end

Request → manual top 3 → approval → draft PO → mark as sent → vendor reply → fallback → delivery status → receipt + review → `supplier_order_history`. Every action writes `audit_log`.

| Step | Writes (live names) | Depends on |
|---|---|---|
| Request | `procurement_requests` (`request_number` generated server-side, `title`, `product_name`, `quantity`, `priority`, `reason`, `required_date`, `status`, `requested_by`, proposed `product_id`) | `item_master` dropdown |
| Manual top 3 | `procurement_shortlists` (rank 1–3, notes) | P1 migration applied |
| Approval | shortlist `approved_by/at`; rules re-implemented in Laravel (approver ≠ requester, `approval_thresholds.max_amount` for the role) | – |
| Draft PO | `purchase_orders` (`status='draft'`, `created_via='manual'`, `created_by`, proposed `supplier_id`) + `po_lines` (`line_number`, `item_description`, `quantity` > 0, `unit_price` ≥ 0, proposed `product_id`) | `vendor_id` nullable |
| Mark as sent | `status='sent'` after approval (`approved_by`, `approved_at`) | Finding 4 |
| Vendor reply | `vendor_responses` (button/email, intent); confirmed → `status='confirmed'`, `vendor_confirmation_status='confirmed'` | Status CHECK migration |
| Fallback | `po_dispatch_attempts`; next-ranked supplier or any supplier | – |
| Delivery status | `status` → `dispatched` → `out_for_delivery` → `delivered` | Status CHECK migration |
| Receipt + review | `goods_receipts` (`quantity_received` > 0, `quantity_accepted`, `is_over_receipt`, `received_by`, `notes` + review columns), `po_lines.received_quantity`, in one transaction | Review columns migration |
| History | `supplier_order_history` (`supplier_id`, `product_id`, `order_date`, `promised_delivery_date`, `actual_delivery_date`, `delay_days`, `on_time`, `quantity`, `unit_price`, `quality_issue`; `po_id` NULL) | ✅ Built: one INSERT per goods receipt via the insert-only `SupplierOrderHistoryWriter` (the only write to a teammate table; never update/delete) |

> **Proposal for the owner of `supplier_order_history` (Akancha):** add a nullable **`purchase_order_id uuid`** column with an FK to `purchase_orders(id)`. Today `po_id` is `integer`, so it can't hold our uuid purchase order ids, and procurement writes it as NULL. History rows then can't be traced back to the PO, receipt or review they came from. With the column, `SupplierOrderHistoryWriter` would fill `purchase_order_id`, and `po_id` could later be retired. Additive and nullable, so no existing rows or code break.

**Exit:** one request walks the whole chain by hand, with a complete audit trail.

## P3: Scoring in code

`ScoringService` over the candidate suppliers (`supplier_products.product_id` → `suppliers`):

| Score | Source |
|---|---|
| Price | `supplier_products.quoted_price` (min-max across candidates) |
| Lead time | Average of `actual_delivery_date − order_date` and `delay_days` from `supplier_order_history`, plus a distance penalty |
| On-time % | Share of `on_time = true` |
| Quality issue rate | Share of `quality_issue = true` + review columns |
| Distance from Varca | Haversine from (15.2320, 73.9437) to `suppliers.latitude/longitude` |
| Composite | Weighted over the dimensions that have data (no phantom zeros) |
| Confidence | Code only: history row count × dimensions covered |

The results pre-fill the P2 manual top-3 form; the human can still edit. **Exit:** ranking is reproducible and has unit tests.

## P4: Three agents (FastAPI + CrewAI): built 2026-12-02

Setup: [SETUP.md](SETUP.md). Code: `agents/procurement/`, `backend/app/Modules/Procurement/Services/Agents/`.

- **Who does what:** code computes scores, confidence and prices. Agents add judgment and language. Agents have no DB access: Laravel sends the data, checks the JSON again and saves it.
- **Supplier Performance Analyst:** green / amber / red flag per supplier with reasons, patterns and data gaps.
- **Vendor Selection Advisor:** top 3 with a rationale, why the others were left out, and a required reason if it differs from the score order. It only sees suppliers that can supply the item (up to 8), and can only pick from those.
- **Email Assistant:** drafts the PO email (the order details are filled in by code) and reads a pasted supplier reply.
- **Invented facts:** a sentence with a number or link that isn't in the data is dropped. Unknown suppliers, extra fields or a wrong format reject the whole answer.
- **Supplier replies are untrusted:** text that gives instructions to the software is never sent to the model and goes to a manager. So does anything unclear, below 0.7 confidence, or that doesn't match the order. A buyer can't record a reply the AI marked for review.
- **Manual mode:** agents down, slow (30 s), refused or invalid → "AI unavailable – manual mode", and the P2 forms work as before.
- **Saved, not repeated:** one `vendor_ai_scores` row per candidate per run (code scores in the columns; inputs, outputs, model and time in `evidence`), plus `audit_log`. The AI only runs when someone clicks "Run AI analysis"; a saved answer shows by itself. If scores or prices change it is marked out of date, and "Re-run AI" refreshes it.
- **`created_via` / shortlist `source`** are `ai` only if the AI top 3 was saved unchanged. The manager still approves.
- **Decision timeline** on each request, from `audit_log`: code score → AI flags → AI pick → approval → PO → reply → delivery.
- **Another delivery date** is a counter-offer (with or without a price). When the manager accepts it, `purchase_orders.expected_delivery` changes, audited with the old and new date. On-time delivery is then measured against the new date. `vendor_responses` has no date column, so the proposed date is kept in the `VENDOR_REPLIED` audit entry.
- **Not built:** a multi-item PO's reply can't be matched to a line (it goes to review).

## P5: Email, links and timeouts: built 2026-12-03

Setup: [SETUP.md](SETUP.md) → Emailing suppliers. Code: `SupplierMailer`, `ReplyMonitor`, `SupplierReplyController`, `procurement:check-replies`.

- **Sending:** Gmail over SMTP with an app password (not the Gmail API). "Send email" in the order panel uses the AI draft, the standard text or your own. If the email fails, the order stays unsent.
- **Who gets it:** while `PROCUREMENT_MAIL_REDIRECT_TO` is set, always that test inbox. Suppliers only if it is empty **and** `PROCUREMENT_MAIL_TO_SUPPLIERS=true`.
- **Confirm / Decline links:** signed, valid 30 days. Opening one only shows the order; the button on the page answers, because mail scanners open links too. Logged with no staff user (`channel = button`).
- **Deadlines** (`PROCUREMENT_AUTOMATION=true` + `php artisan schedule:work`, every 5 minutes, business hours only): a reminder halfway, then no reply = declined. Only for orders emailed from here, and never once any reply is recorded. Phone orders are still timed out by hand.
- **Fallback:** the next supplier's order is approved automatically within the limit and ≤10% above the approved amount (P2 rule). After an automatic timeout or a decline through the link it is also emailed; otherwise it waits for a person.
- **After the top 3 all decline:** the request goes back to Vendor Ranking without those suppliers (P2).
- **Not built:** reading replies from the Gmail inbox. Staff paste a typed reply and use "Classify with AI" (P4). Dispatch / out-for-delivery links.
- **Needs hosting:** the links only work where the supplier can reach the backend. On localhost they open only on that computer.

## P6: Invoices, rule tests, cleanup: built 2026-12-03

- **Live updates:** done without Reverb. Open lists refresh every 20 seconds and when you come back to the window (`useApi` `live`). Reverb would need one more server running all the time, for at most 20 seconds' gain.
- **Decision timeline:** built in P4 (`RequestTimeline`).
- **Invoice match:** the delivery panel shows each linked invoice: ordered, received, billed and the result. The list shows a badge when an invoice doesn't match or needs review. `InvoiceLookup` only reads `invoices` / `invoice_line_items`. Brittany's module links the invoice (`purchase_order_id`, `po_line_id`) and sets `match_status`. Both tables are still empty, so this has only run on test data.
- **Rule tests:** `OrderRulesTest` covers approval limits, the 10% rule, business hours, fallback and rediscovery, on an in-memory database.
- **Old tables:** [proposal for the DB owner](docs/migrations/P6_REVIEW.md), **not applied**. `vendors`, `vendor_evaluations`, `inventory` and 6 old functions move to a `legacy` schema; nothing is deleted. `vendor_quotes` and `vendor_ai_scores` stay, because Vendor Ranking uses them.
- **Hosting:** Vercel runs React and Laravel in one project (`vercel.json`, [DEPLOY.md](DEPLOY.md)), behind a shared access code until the login lands. The AI service and the scheduler aren't online.

## Login (cross-cutting, owned by a teammate)

The app-wide login is a teammate's module (Sanctum token auth on **`users`**, pending team confirmation). Until then, `ActingUser` reads the acting user from `.env`. Because every procurement user column is **uuid → `user_profiles`** (finding 8), adopting `users` (integer) may need **integer user columns** in my tables (e.g. `requested_by_user_id` → `users.user_id`) or a `users` ↔ `user_profiles` mapping. That's decided when the login lands; `ActingUser` is the only place that changes.

## Decisions made

**New items and `item_master` (team decision, 2026-12-02): procurement adds new items on first delivery.**

- After the first goods receipt of a `new_item` request, the delivery screen shows a pre-filled "Add to item master" confirm. A **manager or admin** confirms with one click.
- **Duplicate check first:** same name + brand + unit (ignoring case and outer spaces) links the request to the existing product instead of inserting.
- **Insert-only:** `ItemMasterWriter` has one insert method and no update or delete, like `SupplierOrderHistoryWriter`. The action is audited on the request as `ITEM_MASTER_ADDED` or `ITEM_MASTER_LINKED`.
- Name, category, brand and unit come from the request. The **SKU** is the next `BB-<number>`, the format of 50 of the 58 existing rows.
- **Status** is `inactive`, with the note "Activate after selling price is set". The live column is free text (varchar(50), no CHECK, trigger or policy; checked 2026-12-02), so it accepts the value although all 58 existing rows are `active`. An inactive item can't be reordered in procurement until it's activated.
- Then `product_id` is set on the request and its PO lines, and the receipts recorded so far are written to `supplier_order_history`. Later receipts write their own row. Until the confirm, receipts are audited as `SUPPLIER_HISTORY_SKIPPED`.
- **The Inventory owner completes the item:** selling price, reorder level and barcode are left empty, and the owner sets the status to `active` afterwards. Procurement shows "Selling price not set" until the price is there.

## Open decisions

1. Who owns the unused `purchase_order_status` enum, and should `purchase_orders.status` use it?
2. Akancha's OK for procurement to **insert** `supplier_order_history` rows, and for the proposed `purchase_order_id` column.
3. Tanvi's confirmation of the foreign keys from `procurement_requests` into her forecast tables.
4. Stock source for the reorder fallback (inventory owner).
5. Login: Sanctum on `users`, and the user-column strategy.
6. Inventory owner: is `inactive` the right word for "not set up yet" in `item_master.status`, and do the other modules (e.g. POS) hide inactive items? No existing row uses it yet.
7. Store owner: the full delivery address for PO emails (`PROCUREMENT_EMAIL_STORE_ADDRESS`; now "Varca, Salcete, Goa, India").
8. Team: is it OK to send supplier names, prices and staff review comments to the chosen AI provider? (What is sent: SETUP.md.)
9. `approval_thresholds` has two active `manager` rows (50,000 and 1,000,000). The code uses the higher one.
10. Brittany: confirm that her module links invoices to orders and sets `match_status` (procurement only shows it).
11. DB owner and Inventory owner: OK to apply `P6_apply.sql`?

Settled: P1, P2a, the old-data cleanup and the supermarket seed are applied (verified 2026-12-02). `enforce_po_approval_before_send` is on `purchase_orders` and only needs `approved_by` before draft → sent.
