# DATA MAP: what the chatbots need vs what the team's real database has

**Source of truth for the real database:** `docs/schema/live_schema.md` in the ERP repo (generated 2026-12-01). Everything below is read from that file and
from the ERP repo's code and plans. I have **not** looked at the live data itself (only its structure), so section 6 asks for a read-only check.
My demo database (`database/010-012`) was built on guessed table names and **does not match the real one**. It stays a private sandbox (see section 5).

## 1. What changed in the ERP repo (2026-12-01/02)
- The repo now has `backend/` (**Laravel 13, PHP 8.3**, PostgreSQL on the shared Supabase), `frontend/` (React), `agents/` (Python, port 8001 in the plan), `docs/`, `PHASE_PLAN.md`.
- Laravel today has only the **Procurement module**: `GET /api/procurement/{health, products, suppliers, requests, requests/{id}/candidates, purchase-orders, audit, approvals}` plus write routes for requests, shortlist, PO approve/send/receipt.
- **There is no login yet.** Reads are open and writes use an "acting user" from `.env`. The plan says a teammate will add **Sanctum token login on the `users` table**; it is "pending team confirmation".
- Laravel connects as the database owner, so **Supabase row-level security does not apply**: Laravel must do all authorisation. The team rule is: no migrations, seeders or writes against the shared database from developers' machines; schema changes are *files* the DB owner reviews and applies.
- Ports in the plan: Laravel 8000, agents 8001. **My chatbot backend also defaulted to 8000: run it on 8002 when running everything locally** (and set `VITE_AURA_API_URL` and `CORS_ORIGINS` to match).

## 2. My assumed tables vs the real ones
| I assumed (my sandbox) | Real table(s) | Difference that matters |
|---|---|---|
| `products` + `inventory` | `item_master` (product_id, sku, selling_price, **reorder_level**, status) + `stock_ledger` (current_stock per movement) + `inventory_batches` (quantity_available, **unit_cost**) | stock = newest `stock_ledger.current_stock`; no cost price on the item |
| `sales_orders` + items (with customer, status, cost) | `sales_order` = **one row per sold line** (order_id, product_id, qty_sold, unit_price, tot_amt, sale_date, store_location) | no customer, no order status, no cost on a sale |
| `customers` via Supabase Auth | `customers` (phone, OTP-verified): the B2C app's own login | **nothing links an order to a customer** |
| `customer_invoices` (money owed *to* the store) | `invoices` = **supplier bills** (money the store owes) + `payments` (customer payments: method, status) | "who owes me" = pending `payments`; "what do I owe" = unpaid `invoices` |
| `expenses` | **no such table** | rent, payroll, utilities are not stored anywhere |
| `vendors`, `vendor_evaluations`, `vendor_ai_scores` | `suppliers` + `supplier_products` (quoted_price) + `supplier_order_history` (on_time, delay_days, quality_issue) | the old vendor tables are planned to be **retired** (PHASE_PLAN P6): do not build on them |
| `user_profiles` roles admin/manager (+buyer) | `users` (int id, role **admin/manager/staff**, password_hash) and `user_profiles` (uuid, buyer/manager/admin) | two user tables; the login will use `users` |
| my local `chat_audit.jsonl` | `ai_chat_logs` (user_id -> users, query_text, response_text, related_module) already exists | chatbot logging has a home |

## 3. Tool by tool
**Finance assistant (admin)**
| Tool | Can it work on real data? | Source / what is missing |
|---|---|---|
| revenue, orders, average basket, top products | **Yes** | `sales_order` (sum `tot_amt` by `sale_date`; distinct `order_id`) joined to `item_master` |
| procurement spend, open purchase orders | **Yes** | `purchase_orders` (+ `suppliers`), Rhea's module |
| expenses by category | **No** | no expenses table |
| profit (net / gross) | **No** | needs expenses and a cost per sale (partial cost only: `inventory_batches.unit_cost`, `supplier_products.quoted_price`) |
| "Who owes me money?" | **Partly** | pending customer `payments` (e.g. cash on delivery). A *new* tool "What do I owe suppliers?" fits `invoices` (unpaid, due_date) |
**Stock & supplier assistant (manager)**
| Tool | Real data? | Source |
|---|---|---|
| stock level, low stock | **Yes** | `item_master.reorder_level` vs newest `stock_ledger.current_stock` (the open decision "which table is the stock source" is on the ERP team's list) |
| **forecast: "predicted stock-out in N days"** | **Yes, new** | `demand_forecast` (predicted_stockout_days, recommend_reorder_qty): the bot can quote the forecasting module instead of "no forecasts" |
| suppliers, **who supplies product X** | **Yes, better than my demo** | `suppliers` + `supplier_products` |
| supplier performance | **Yes** | on-time %, average delay, quality-issue rate from `supplier_order_history`; Rhea's scoring service result is available via her `/candidates` endpoint |
| pending restock requests | **Yes** | `procurement_requests` (status pending): Rhea's `/api/procurement/requests` |
**Customer assistant**
| Tool | Real data? | Source / missing |
|---|---|---|
| product search, price, in/low/out of stock | **Yes** | `item_master` (active) + stock ledger |
| "Where is my order?" | **Blocked** | no order header with a customer link; `delivery_tracking` can give delivery status once an order is linked. Needs the B2C owner |
| customer login for the bot | **Undecided** | customers log in by phone OTP (not Sanctum users) |

## 4. Login and roles (for the console and the bots)
Console roles after login: `admin` (everything), `manager` (Products & Inventory, Procurement), `staff` (and anything else): no access. Update `ROLE_ROUTES` to use `staff` instead of `buyer`.
The bots will verify the Sanctum token with Laravel (`GET /api/me`) once the login exists. Until then, use demo mode.

## 5. Safe rules while you have Supabase access
- **Do NOT run `database/010`, `011` or `012` on the shared database.** 010 alters shared tables and creates tables with names that collide with the team's design; 011 inserts fake data; **012 deletes the team's rows**. They are for **your own** separate sandbox project only.
- On the shared database: **read-only**. Use `database/shared_db_readonly_checks.sql` (SELECT only; tested on a local copy of the real structure).
- Schema changes are proposals (files) for the DB owner, in the style of `docs/migrations/`. Mine will be re-based on the real names after the check results.
- Never put the shared database's password or service_role key in my backend, GitHub or Vercel. The chatbot should reach data **through Laravel**, which already holds the database credentials.

## 6. Next steps
1. **You:** run `shared_db_readonly_checks.sql` in the shared project's SQL Editor and send me the result table. It shows which tables are populated, how recent the data is, whether revenue and stock can be computed, and what is missing.
2. **Team (decide):** the data path: Laravel read endpoints for the bots (my preference, matches the team's flow) vs direct database views. Who writes `ai_chat_logs`. Who owns the order/customer link. Whether expenses will exist at all.
3. **Me:** after 1 and 2: rewrite the bots' data layer on the real tables (stock via ledger, sales-based finance, payables, forecasts, product-to-supplier), draft read-only SQL views as a migration *proposal*, and re-base `ERP_API_CONTRACT_FOR_CHATBOTS.md` / `LARAVEL_API_GUIDE.md`.
**Hold:** the Laravel teammate should **not start implementing** `ERP_API_CONTRACT_FOR_CHATBOTS.md` / `LARAVEL_API_GUIDE.md` yet. Both are drafts written before I saw the real schema.
