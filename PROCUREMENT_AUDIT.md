# Procurement Audit (Part 1)

Date: 2026-12-01. Revision 4: re-checked against the live schema in `docs/schema/*.csv`. The only code change so far is the login fix (section G). Nothing has been committed, pushed or deployed.

## ⚠️ Backend reality (read first)

**No Laravel code exists and there is no `/agents`.** `backend/` holds only old SQL migration files. **The React app talks to Supabase directly** with the anon key in `frontend/.env`. Every call below has to move behind a Laravel endpoint (React → `api.js` → Laravel → DB), and every RPC's logic becomes Laravel code.

| # | Where (frontend/src/…) | Direct Supabase call | Table / RPC | Future Laravel endpoint (proposal) |
|---|---|---|---|---|
| 1 | `lib/auth/CurrentUserContext.tsx:53` | `from('user_profiles').select` | user_profiles | `GET /api/me` |
| 2 | `lib/auth/CurrentUserContext.tsx:76,82` | `auth.getSession`, `auth.onAuthStateChange` | Supabase Auth | Sanctum session |
| 3 | `lib/auth/CurrentUserContext.tsx:97` | `auth.signInWithPassword` (dev switcher) | Supabase Auth | dev-only acting user (see G) |
| 4 | `lib/auth/CurrentUserContext.tsx:114` | `auth.signOut` | Supabase Auth | `POST /api/logout` |
| 5 | `lib/procurement/queries.ts:16` `fetchVendors` | `from('vendors').select` | vendors | `GET /api/suppliers` (→ `suppliers`) |
| 6 | `queries.ts:25` `createVendor` | `from('vendors').insert` | vendors | remove (supplier creation is Akancha's module) |
| 7 | `queries.ts:55` `fetchRequests` | `from('procurement_requests').select` + joins | procurement_requests, vendors, user_profiles | `GET /api/procurement/requests` |
| 8 | `queries.ts:64` `createRequest` | `auth.getUser`, count query, `insert` | procurement_requests | `POST /api/procurement/requests` |
| 9 | `queries.ts:112` `approveRequest` | `rpc('approve_procurement_request')` | RPC | `POST /api/procurement/requests/{id}/decision` |
| 10 | `queries.ts:128` `fetchPurchaseOrders` | `from('purchase_orders').select` + joins | purchase_orders, vendors, po_lines | `GET /api/procurement/purchase-orders` |
| 11 | `queries.ts:137` `createPurchaseOrder` | `auth.getUser`, count, `insert` ×2 | purchase_orders, po_lines | `POST /api/procurement/purchase-orders` |
| 12 | `queries.ts:188/196/219` `updatePOLine` / `addPOLine` / `deletePOLine` | `update` / `insert` / `delete` | po_lines | `PATCH/POST/DELETE /api/procurement/purchase-orders/{id}/lines` |
| 13 | `queries.ts:224` `updatePOStatus` | `update` | purchase_orders | `POST /api/procurement/purchase-orders/{id}/status` |
| 14 | `queries.ts:236` `recordVendorConfirmation` | `update` | purchase_orders | `POST /api/procurement/purchase-orders/{id}/vendor-response` |
| 15 | `queries.ts:250` `cancelPO` | `update` | purchase_orders | `POST /api/procurement/purchase-orders/{id}/cancel` |
| 16 | `queries.ts:263` `fetchGoodsReceipts` | `select` + joins | goods_receipts | `GET /api/procurement/receipts` |
| 17 | `queries.ts:272` `createGoodsReceipt` | `auth.getUser`, 5 queries, `rpc('upsert_inventory_on_receipt')` | goods_receipts, po_lines, purchase_orders, inventory | `POST /api/procurement/receipts` (one DB transaction) |
| 18 | `queries.ts:355` `fetchInventory` | `select` | inventory | `GET /api/procurement/stock` (→ `item_master`) |
| 19 | `queries.ts:366` `fetchThresholds` | `select` | approval_thresholds | server-side only |
| 20 | `queries.ts:378` `fetchUserProfile` | `select` | user_profiles | `GET /api/me` (currently unused) |
| 21 | `lib/procurement/aiQueries.ts:4/13` | `select` / `auth.getUser` + `upsert` | vendor_quotes | `GET/PUT /api/procurement/requests/{id}/quotes` |
| 22 | `aiQueries.ts:32` `runVendorEvaluation` | `rpc('evaluate_vendors_for_request')` | RPC | `POST /api/procurement/requests/{id}/rank` |
| 23 | `aiQueries.ts:48` `fetchVendorScores` | `select` + join | vendor_ai_scores, vendors | `GET /api/procurement/requests/{id}/ranking` |
| 24 | `aiQueries.ts:58` `fetchAITimeline` | `select` | audit_log | `GET /api/procurement/requests/{id}/timeline` |
| 25 | `lib/procurement/poApproval.ts:8` | `rpc('approve_po')` | RPC (**not defined in any migration; existence unverified**) | `POST /api/procurement/purchase-orders/{id}/approve` |
| 26 | `poApproval.ts:14` | `rpc('reject_po')` | RPC (same) | `POST /api/procurement/purchase-orders/{id}/reject` |

Components that reach Supabase through these functions: `Procurement.tsx` (`loadAll`), `RequestsTab`, `VendorsTab`, `OrdersTab`, `ReceiptsTab`, `AIEvaluationTab`, `LowStockPanel`, `VendorEvaluationWorkspace`, `DecisionTimeline`, `DraftPOCard`, and `TopHeader` (via the user context).

## 0. Ground rules and schema source

| Rule | Status |
|---|---|
| **Source of truth = `docs/schema/tables_columns.csv` + `foreign_keys.csv`** (live). They override the migrations. | ✅ Applied in this revision. **The CSVs don't show** defaults, CHECK constraints, enum values, functions/RPCs, triggers or RLS policies, so findings about those are still marked *unverified*. |
| **Never write to the shared Supabase DB.** No migrations, seeders, `migrate:fresh` or any other writes. | Followed. Everything in "Proposed additions" is a proposal for the DB owner. The 8 files in `backend/supabase/migrations/` are out of date; **do not run them.** |
| Master tables | **`suppliers`** = vendors. **`item_master`** = products. Vendor history and delivery reviews go to **`suppliers` + `supplier_order_history`**, not `vendors` / `vendor_evaluations`. |

## A. Structure

| Rule in brief | Reality |
|---|---|
| `/frontend` React, UI only | React calls Supabase directly (26 places; see Backend reality). |
| `/backend` Laravel | **None.** Only out-of-date SQL migrations. |
| `/agents` FastAPI + CrewAI | **None.** |
| No DB keys in frontend | `frontend/.env` holds the Supabase URL and anon key. |
| No business logic in React | Business logic lives in React (below) and in Postgres RPCs. |

| Business logic in React | File |
|---|---|
| PR/PO number generation (`count(*)+1`, race-prone) | `lib/procurement/queries.ts` `createRequest`, `createPurchaseOrder` |
| PO total calculation | `queries.ts` `createPurchaseOrder` |
| Over-receipt check, received qty, PO status roll-up (non-atomic) | `queries.ts` `createGoodsReceipt` |
| PO state machine (old status list) | `lib/procurement/stateMachine.ts` |
| Reorder rule (on hand < `reorder_point`; order up to 2×; priority if <40%) | `components/procurement/LowStockPanel.tsx` |
| Approval "blockers" (self-approval, unverified vendor, role limit) | `DraftPOCard.tsx`, `RequestsTab.tsx` |
| Vendor eligibility, confidence floor 0.5, stale 48h | `VendorEvaluationWorkspace.tsx`, `AIEvaluationTab.tsx` |

## B. Backend objects (no Laravel, so Postgres objects as defined in the migrations)

Whether each one **exists live is unverified**: the CSVs list tables only.

| Object | Kind | What it does | Saves? | Tables | Called by frontend? |
|---|---|---|---|---|---|
| `current_user_role()` + RLS policies | fn / policy | Role-based access, all `TO authenticated` | – | all procurement tables | via every query |
| `handle_new_user` | trigger | Creates a `user_profiles` row (role `buyer`) on signup | yes | user_profiles | – |
| `approve_procurement_request` | RPC | Approve/reject request; self-approval and `approval_thresholds` checks; audit_log | yes | procurement_requests, approval_thresholds, audit_log | yes |
| `upsert_inventory_on_receipt` | RPC | Inventory increment; **broken idempotency** | yes | inventory | **yes, still called** |
| `record_goods_receipt` | RPC | Atomic, idempotent fix for the above | yes | goods_receipts, po_lines, purchase_orders, inventory | **no, never called** |
| `evaluate_vendors_for_request` | RPC | Rule-based scoring of all active `vendors` | yes | vendors, vendor_quotes, vendor_evaluations, vendor_ai_scores, audit_log | yes |
| `approve_po` / `reject_po` | RPC | Called by `poApproval.ts` | ? | ? | **not in any migration**, so Draft PO approve/reject likely fails |
| Scheduler / jobs / mail / events / Reverb | – | **None** | – | – | – |

## C. Frontend: Procurement tab

Entry: `frontend/src/pages/Procurement.tsx`, 7 sections, all live Supabase data via `loadAll()` (the mock `purchaseOrders` props from `App.jsx` are ignored).

| Section / component | Data | Persists? | Notes |
|---|---|---|---|
| Overview (inline) | API | read-only | Overlaps with Command Center |
| Command Center: `CommandCenter.tsx` | API | via children | **Cluttered:** 5 KPIs plus 6 panels in 3 columns |
| ↳ `LowStockPanel.tsx` | API | yes | Reads `inventory.reorder_point`, **which exists live** ✅ |
| ↳ `DemandSummary.tsx` | API | read-only | "Demand" = open requests, not a forecast |
| ↳ `VendorEvaluationWorkspace.tsx` | API | yes (RPC) | Duplicates the AI Evaluation tab |
| ↳ `DecisionTimeline.tsx` | API | read-only | `AI_%` audit rows only |
| ↳ `DraftPOCard.tsx` | API | likely fails | Calls `approve_po` / `reject_po` |
| ↳ `ReceivingCards.tsx` | API | read-only | |
| Requests: `RequestsTab.tsx` | API | yes | Free-text `product_name` |
| Vendors: `VendorsTab.tsx` | API | yes | Writes to `vendors`, not `suppliers` |
| AI Evaluation: `AIEvaluationTab.tsx` | API | yes | Duplicates the workspace and timeline |
| Purchase Orders: `OrdersTab.tsx` (600 lines) | API | **PO insert likely fails** | "Send" = status flip only. Doesn't set `created_via`, which is `NOT NULL` live (see F). |
| Goods Receipts: `ReceiptsTab.tsx` | API | yes | Free-text SKU/location; broken receipt path |

Elsewhere: `src/data/mockData.js` feeds Dashboard, Inventory, Sales, Accounts and Users (the Dashboard's PO widgets use mock POs).

## D. Agents / "AI"

No agent code, LLM calls or Python anywhere. Everything labelled "AI" (AI Evaluation, AI Procurement Command Center, AI decision timeline, "Scoring engine · 5 dimensions", `AI_EVALUATION_RUN`) is SQL arithmetic:
- `price` = min-max over manual quotes.
- `delivery`/`reliability`/`performance` = averages of `vendor_evaluations` (the wrong table).
- `risk` = a lookup on `source_type` × `is_verified`.
- `confidence` = dimensions_scored / 5.

The calculation belongs in code under the brief, but it should move to Laravel, and the labels overstate it. There are no flags, no rationale and no top-3 list.

## E. Flow gap table (17 steps)

| # | Step | Status | Where | Needed (live-schema names) |
|---|---|---|---|---|
| 1 | Reorder signal | **Partial** | `LowStockPanel.tsx` (manual button, reads `inventory`) | Scheduler reads `ai_recommendations` (`product_id, recommend_qty, priority, reason, status`) / `demand_forecast.recommend_reorder_qty`; fallback `item_master.reorder_level`. ✅ all exist live. |
| 2 | Candidate distributors | **Wrong** | RPC ranks **all** active `vendors` | `supplier_products` where `product_id` = X → `suppliers`. If none, call Akancha's search API. ✅ tables exist. |
| 3 | Code scores | **Partial / Wrong** | SQL RPC 007 | From `supplier_order_history`: `on_time`, `delay_days`, `promised_delivery_date`/`actual_delivery_date`, `quality_issue`, `unit_price`; price from `supplier_products.quoted_price`; distance from `suppliers.latitude/longitude`. ✅ all exist live. |
| 4 | Supplier Performance agent | **Missing** | – | `/agents` |
| 5 | Vendor Selection agent, top 3 | **Missing** | – | Agent; confidence in Laravel |
| 6 | Show AI decision | **Partial** | `VendorEvaluationWorkspace`, `AIEvaluationTab` | Qty, unit price, expected delivery, flags, rationale; one screen |
| 7 | Manager approves top-3 once | **Missing** | – | No table for it (proposed) |
| 8 | Auto draft PO + realtime | **Partial** | Manual button | Laravel + Reverb; set `created_via` |
| 9 | Email agent + Gmail + signed links | **Missing** | "Send" = status flip | Gmail API, signed routes. `suppliers.email` ✅ exists. |
| 10 | Timeout + reminder | **Missing** | – | Scheduler; dispatch-attempt table (proposed) |
| 11 | Handle / classify reply | **Missing** | Manual confirm button | Signed-link handler; `vendor_responses` (proposed) |
| 12 | Fallback #2/#3 | **Missing** | – | Dispatch attempts (proposed) |
| 13 | All decline → rediscover | **Missing** | – | Exclusion list + step 2 |
| 14 | Confirmed + delivery status | **Partial** | `vendor_confirmation_status` set manually | Laravel status constants on `purchase_orders.status` (text) |
| 15 | Goods receipt form | **Partial** | `ReceiptsTab.tsx` | Condition, damaged qty, wrong brand, rating, comments (proposed). Wire `record_goods_receipt` or its Laravel equivalent. |
| 16 | Performance history + 3-way match | **Missing** | Scoring reads `vendor_evaluations` | Write to `supplier_order_history`; match with `invoices`/`invoice_line_items`. **Blocked:** `supplier_order_history.po_id` and `invoices.po_id` are **integer**, while `purchase_orders.id` is uuid. |
| 17 | Audit every step | **Partial** | Only approve/reject and AI runs | Laravel logs every step to `audit_log` (`entity_id` uuid) |

## F. Database (re-checked against the CSVs)

**Tables my code uses**, all present live: `user_profiles`, `vendors`, `procurement_requests`, `purchase_orders`, `po_lines`, `goods_receipts`, `vendor_evaluations`, `approval_thresholds`, `audit_log`, `inventory`, `vendor_quotes`, `vendor_ai_scores`. **No teammate tables are used.**

### Re-check results

| Earlier finding | Live CSV says | Result |
|---|---|---|
| `inventory.reorder_point` "not in any migration" | `reorder_point integer NOT NULL` | ✅ **Exists.** LowStockPanel is fine. |
| `purchase_orders.created_via` | `created_via text NOT NULL` | ✅ Exists. 🔴 **New risk:** `createPurchaseOrder()` never sets it. If there's no DB default (CSV can't show defaults), **every PO insert fails**, manual and "AI" alike. |
| Teammate tables "not in repo" | `suppliers`, `supplier_products`, `item_master`, `supplier_order_history`, `ai_recommendations`, `demand_forecast`, `invoices`, `invoice_line_items`, `purchase_order_items`, `inventory_batches`, `stock_ledger`, `users`, `activity_log`, `ai_chat_logs` | ✅ **All exist.** |
| int ↔ uuid PO links (from the brief) | `purchase_order_items.po_id`, `invoices.po_id`, `supplier_order_history.po_id`, `inventory_batches.purchase_order_id` are **integer**, with no FK to `purchase_orders` | ✅ **Confirmed broken.** None can reference a uuid PO. |
| `goods_receipts.received_by` (migration 005 made it nullable) | `uuid NOT NULL` | Migration 005 isn't applied live. Receipts need a signed-in user. |
| `vendor_evaluations.evaluated_by` (005) | `uuid NOT NULL` | Same. |
| `purchase_orders.created_by` (004) | `uuid` (nullable) | 004 is applied. |
| `po_lines.created_at` | exists live (not in migrations) | Info only |
| `approve_po` / `reject_po`, `record_goods_receipt`, RLS, triggers | not in the CSVs (functions) | **Still unverified** |
| CHECK constraints (`purchase_orders.status`, `procurement_requests.priority`, `audit_log.entity_type`, `approval_thresholds.role`) | CSVs show `text` only | **Unverified.** Migration 001 created a CHECK on `purchase_orders.status`. **If it's still live, the new status constants are rejected.** Confirm with the DB owner. |
| Enum values: `suppliers.source`, `supplier_products.product_match_score`, `delivery_tracking.status` | `USER-DEFINED` | **Values unknown.** Needed for the seed file. |

### Key mismatches with the master tables

| Need | Live reality | Consequence |
|---|---|---|
| Procurement → `suppliers` | `suppliers.supplier_id` is **integer**; `procurement_requests.vendor_id`, `purchase_orders.vendor_id` (**NOT NULL**), `vendor_quotes.vendor_id` and `vendor_ai_scores.vendor_id` are **uuid → `vendors`** | Can't point at `suppliers` without new columns (proposed) |
| Procurement → `item_master` | `item_master.product_id` is **integer**; `procurement_requests` and `po_lines` have **no product_id**, only free text | New columns needed (proposed) |
| Identity | Two systems: `user_profiles` (uuid, Supabase Auth; used by all procurement tables) vs `users` (integer, `role` enum, `password_hash`; used by `invoices.validated_by` and `ai_chat_logs`) | Laravel auth must pick one. Procurement data is keyed to `user_profiles`. |
| Audit | `audit_log` (uuid) vs `activity_log` (integer) | Keep `audit_log` |
| Stock | `inventory` (mine, free-text SKU) vs `item_master` + `stock_ledger` + `inventory_batches` | Receipts should eventually post to `stock_ledger` / `inventory_batches`, but `inventory_batches.purchase_order_id` is integer (broken link) |
| Delivery tracking | `delivery_tracking` exists (`reference_id` **integer**, `driver_id` → `delivery_partners`) | Looks like customer delivery; can't reference a uuid PO, so use PO status constants instead |

### PO statuses

`purchase_orders.status` is `text` live, so no schema change is needed (subject to the CHECK caveat above). Laravel constants: `draft, pending_approval, approved, sent, confirmed, declined, dispatched, out_for_delivery, delivered, cancelled`. Replace `stateMachine.ts`.

### Proposed additions (proposals only; the DB owner applies them)

| Table | Proposal | Why |
|---|---|---|
| **new** `po_dispatch_attempts` | request_id uuid, purchase_order_id uuid, rank int, supplier_id int → suppliers, sent_at, deadline, reminder_sent bool, outcome text | Steps 10–13. No live table exists. |
| **new** `vendor_responses` | purchase_order_id uuid, intent (counter_offer / partial_qty / question / …), counter_price, partial_qty, raw_email, parsed_confidence, notes, received_at | Only counter-offer and partial qty need a table; confirm/decline are PO statuses |
| **new** `delivery_reviews` (or columns on `supplier_order_history`) | goods_receipt_id uuid / history_id, condition, damaged_qty, wrong_brand bool, rating, comments | `supplier_order_history` has `quality_issue` only |
| **new** top-3 shortlist/approval | request_id, supplier_id, rank, notes, approved_by, approved_at, source | Step 7; no live table |
| `purchase_orders` | + `supplier_id integer` → suppliers; make `vendor_id` nullable during migration | Use the master vendor table |
| `procurement_requests` | + `product_id integer` → item_master; + `supplier_id integer`; + source field (only `purchase_orders` has `created_via`) | Master tables; AI/manual source |
| `po_lines` | + `product_id integer` → item_master | Master product table |
| int ↔ uuid PO links | Change `supplier_order_history.po_id`, `invoices.po_id`, `purchase_order_items.po_id` and `inventory_batches.purchase_order_id` to uuid (or add a uuid column). **Teammates' tables, so it's their decision.** | Steps 16, 3-way match |
| `purchase_orders.created_via` | Add a DB default (e.g. `'manual'`) **or** set it in code | Avoids the PO insert failure |

## G. Login: fixed and checked (frontend only)

| Item | Before | Now |
|---|---|---|
| Sign-in screen | `Procurement.tsx` → `components/procurement/Login.tsx` ("AURA ERP – Sign in"), plus an in-page Sign out | **Removed** (`Login.tsx` deleted). With no session the tab shows a notice, never a form. |
| Auth state | Module-level `lib/procurement/AuthContext.tsx` | **Deleted.** One app-level `lib/auth/CurrentUserContext.tsx` (`CurrentUserProvider` in `main.jsx`, `useCurrentUser()`), used by the header, `Procurement.tsx`, `RequestsTab`, `VendorsTab` and `DraftPOCard`. |
| Header user | Hardcoded | Context user (`user_profiles.full_name` / `role`); falls back to the old hardcoded name when signed out |
| Dev "Acting as" | – | Manager / Staff in the header menu. Only under `npm run dev` + `VITE_DEV_ROLE_SWITCHER=true`. Signs in as existing accounts from git-ignored `frontend/.env.development.local`. |
| Backend identity | Supabase session → `auth.uid()`, RLS, `*_by` columns, thresholds | Unchanged (still a real session) |

### Test results (2026-12-01)

| Check | How | Result |
|---|---|---|
| Production build | `vite build` | ✅ Builds. The bundle contains **0** occurrences of "Acting as" / `VITE_DEV_*`, so the switcher is stripped. |
| Dev server | `VITE_DEV_ROLE_SWITCHER=true vite` on :5199 | ✅ Started; app index served (200). |
| Old sign-in form gone | Fetched the modules the dev server actually serves | ✅ `Procurement.tsx` imports no Login and contains no sign-in/password markup; it uses `CurrentUserContext`. `Login.tsx` and the old `AuthContext.tsx` aren't served (the server falls back to the HTML shell, so they no longer exist). |
| Switcher present in dev | Same | ✅ `TopHeader.jsx` includes "Acting as (dev only)"; `DEV_ROLE_SWITCHER` evaluates from `DEV && VITE_DEV_ROLE_SWITCHER === "true"`. |
| **Click-through: switch Manager ↔ Staff, Procurement loads** | Headless Edge via puppeteer | ❌ **Not done.** Edge (v158, with an update pending) failed to launch headless, both sandboxed and unsandboxed. **I did not see the UI rendered.** |
| **Real sign-in as Manager / Staff** | – | ❌ **Not possible yet:** `frontend/.env.development.local` doesn't exist, so no dev accounts are configured. Clicking a role would show "No dev account configured for manager." |

### Accounts needed for the switcher (created by the DB owner; I won't write to the shared DB)

| Acting as | Needs | `user_profiles` row |
|---|---|---|
| Manager | A Supabase Auth user (email + password) | `id` = that auth user's id, **`role = 'manager'`**, `full_name` set |
| Staff | A second Supabase Auth user | `id` = its id, **`role = 'buyer'`**, `full_name` set |

Notes:
- Two separate accounts are required because approval rejects approver = requester.
- On signup, the `handle_new_user` trigger (if live) auto-creates a `buyer` row; the owner then changes one account's role to `manager`.
- `approval_thresholds` needs active rows for `buyer` and `manager`.
- Put the emails and passwords in `frontend/.env.development.local` (copy `.env.development.local.example`).

### Laravel changes once it exists (proposal; nothing deleted)

| Piece | Change |
|---|---|
| Auth | Sanctum; `auth:sanctum` on all procurement routes. Pick `user_profiles` (uuid) vs `users` (int) as the identity (see F). |
| Acting user | Middleware → `user_profiles` row. Dev-only `X-Acting-User` honoured only when `APP_ENV=local`. |
| `approved_by` / `created_by` | From `auth()->id()`, never from the request body |
| Role checks | Policy/Gate on `user_profiles.role` + `approval_thresholds.max_amount` |
| Frontend | `api.js` sends the session; `CurrentUserContext` reads `/api/me` |

## H. Pharmacy data

| Where | Found |
|---|---|
| Repo source, migrations, `dist/`, git history | **None** |
| Live DB rows | Found later in procurement and teammate tables; see `docs/migrations/cleanup_old_data_REVIEW.md` |
| Other wrong-domain seed data | ✅ **Removed** (2026-12-02): `002_seed_data.sql` deleted, inventory seed block removed from `003_phase1_additions.sql`. Supermarket demo data: `docs/seed/supermarket_seed.sql`. |
| Frontend sample data | `src/data/mockData.js`: already Goa FMCG, but with a different product/supplier list from the brief |

## I. Proposed UI structure

| Sub-tab | One job | Existing pieces |
|---|---|---|
| **Requests** | Reorder signals, manual requests, approval | `RequestsTab`, `LowStockPanel`, `DemandSummary` |
| **Vendor Ranking** | Top 3, flags, rationale, confidence; approve once | `VendorEvaluationWorkspace`, `DecisionTimeline` (drop `AIEvaluationTab` after merging quote entry) |
| **Purchase Orders** | Drafts, dispatch attempts, replies, status | `OrdersTab` (split), `DraftPOCard` |
| **Deliveries & Receipts** | Delivery status, receipt + review, 3-way match | `ReceiptsTab`, `ReceivingCards` |
| **Suppliers** | Read `suppliers` + `supplier_order_history` | `VendorsTab` (re-point) |
| **Approvals / Audit** | Pending approvals, full audit trail | `DraftPOCard` logic, `DecisionTimeline` (all actions) |
| Remove | – | Overview, `CommandCenter` mega-screen (keep KPIs as a strip). `Login` already removed. |

## J. Manual mode

| Step | Manual form? | Same path as AI? | Exact fields / FK dropdowns? | Missing |
|---|---|---|---|---|
| Reorder signal | **Yes** (`RequestsTab`) | **Yes** (`createRequest`) | **No:** free-text `product_name`; no `product_id` column live | `item_master` dropdown (+ proposed `product_id`) |
| Find distributors | **Partial** (`VendorsTab` → `vendors`) | n/a | **No:** wrong table | Pick `suppliers` via `supplier_products.product_id` |
| Scoring + ranking | **No** | – | – | Pick and order top 3 with notes; edit AI list |
| Approve top-3 | **No** | – | – | Form + proposed table |
| Draft PO | **Yes** (`OrdersTab`) | **Yes** (`createPurchaseOrder`) | **Partial:** `vendors` dropdown; free-text `item_description`; **doesn't set `created_via`**; header not editable | `suppliers` / `item_master` dropdowns, `created_via`, header edit |
| PO email | **No** ("Send" = status flip) | – | – | Editor; send vs "sent outside system" |
| Vendor reply | **Partial** (confirm/reject) | – | `vendor_confirmation_status` only | Counter-offer / partial qty → `vendor_responses` |
| Fallback | **No** | – | – | Next vendor / any vendor |
| Delivery status | **No** | – | Status constants (text column) | Form |
| Goods receipt | **Partial** (`ReceiptsTab`) | – | Free-text SKU/location | Review fields → `supplier_order_history` / proposed |
| Invoice match | **No** | – | Blocked: `invoices.po_id` integer | Manual link after the type fix |

| Cross-cutting | Status |
|---|---|
| One backend, two entry points | Partly (shared create functions); no Laravel |
| AI output editable before save | **No** |
| Record source | **No:** `created_via` exists live but is never set |
| Manual actions in `audit_log` | **No** (only approvals and AI runs) |
| Agent health-check + banner | **No** |
| Manual entries feed history | **No:** nothing writes `supplier_order_history` |

## K. Deployment and branding (flags only)

| Issue | Detail |
|---|---|
| **GitHub Pages can't host the backend** | Pages serves static files only. Laravel, FastAPI/CrewAI, the scheduler, queues, Gmail polling and Reverb need real hosts: PHP (VPS with PHP-FPM, nginx, cron and a queue worker, or Forge / Railway / Render) and Python (a container on Render / Railway / Fly.io). React can stay on Pages using `VITE_API_URL` (CORS + HTTPS). |
| **Wrong product name** | `Sidebar.jsx:50` says **"NEXUS ERP"** (the product is **AURA ERP**), and `App.jsx` uses a `nexus_sidebar_collapsed` key. Not changed (shared app shell). |

## Part 2 plan (not started; waiting for approval)

| # | Change | Where | Rules |
|---|---|---|---|
| 1 | Login | ✅ Done (G). Remaining: the DB owner creates the 2 accounts, then a real click-through test. | – |
| 2a | Supermarket sample data | **Frontend mock/sample files only:** `frontend/src/data/mockData.js` (inventory, purchase orders, suppliers) → the 8 products and 5 distributors from the brief, INR, case quantities | No backend or DB writes |
| 2b | Seed file | **`docs/seed/supermarket_seed.sql`**, written but **never run** by me. Exact live columns: `item_master` (sku, barcode, product_name, category, brand, unit_of_measure, selling_price, reorder_level, status), `suppliers` (name, phone, email, address, city, latitude, longitude, website, source, rating, is_previous_supplier), `supplier_products` (supplier_id, product_id, product_name_raw, quoted_price, product_match_score, source, fetched_at), `supplier_order_history` (supplier_id, product_id, order_date, promised_delivery_date, actual_delivery_date, delay_days, on_time, quantity, unit_price, quality_issue; `po_id` left NULL) | No new columns. FKs resolved by natural key (sku / supplier name), not hardcoded ids. |
| 2c | Distributor history profiles | `supplier_order_history` rows: Salcete = reliable, Varca = cheap but `quality_issue`, Colva = often late (`delay_days`), Navelim = improving, Verna = thin (1–2 rows) | Uses existing columns only |
| ⚠️ | Needed before 2b | **Enum values** for `suppliers.source` and `supplier_products.product_match_score` (CSV shows `USER-DEFINED`). Without them the seed uses clearly marked placeholders. | – |

---
**STOP: waiting for your approval before Part 2.**
