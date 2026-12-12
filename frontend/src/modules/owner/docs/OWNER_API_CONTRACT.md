# Owner Console: API contract for the Laravel teammate

**Status: PROPOSAL.** Nothing here exists yet and the console does not call any of it. Each section says which console screen is waiting for it. Until an endpoint exists, that screen shows a "not connected" panel (never a placeholder number).
All endpoints are **GET unless stated**, JSON, Bearer token (Sanctum), money as plain numbers in rupees, dates `YYYY-MM-DD`. **Laravel enforces the role** (`admin` for everything below unless noted); the console's route hiding is only a convenience. No endpoint here writes, approves or pays anything.
Source of truth is the real schema (`docs/schema/live_schema.md` in the ERP repo; see `DATA_MAP.md`). The `/api/owner/...` prefix is a suggestion, so rename it to match the module layout.


## STATUS UPDATE: sections 1 to 3 are now built (Laravel branch `owner-console`, module `backend/app/Modules/Owner`)
Read-only, admin only (`auth:sanctum` + `role:admin`, sign in through `/api/auth/login`), GET only, no migrations. Not merged yet: until your team merges it and
runs it, these endpoints answer 404 and the console keeps showing "not connected". Differences from the proposal below:
* `GET /api/owner/sales/summary` also returns `units`, `basis` and a `previous` object (the period of equal length just before), for "vs last period".
* `GET /api/owner/inventory` returns `{ data: [...], meta: { current_page, last_page, per_page, total } }`; `stock_status` is `in_stock | low | out | unknown` (`unknown` = no stock_ledger row, never guessed). `GET /api/owner/inventory/health` returns `{ in_stock, low, out, unknown, total }`.
* `GET /api/owner/activity` rows are `{ id, at (UTC ISO), source, user: {id,name}|null, action, module, record_id, summary, old_values, new_values }` with `meta`, and the extra filters `source`, `q`, `user_id`.
* Dates: `from`/`to` are `YYYY-MM-DD`, both included; default is the last 30 days; at most 366 days.
* **Supplier invoices and payments already exist** in the teammates' Ocr module: `GET /api/ocr/invoices` (and `/api/ocr/delivery-cases/for-owner` for the owner's decisions). Section 4 below is therefore not needed; the Finance page should read `/api/ocr/invoices`. Approving or paying stays a human step in the ERP, never in this console.
* Sections 5 (users, settings) are still proposals.
Full details: `backend/app/Modules/Owner/README.md` in the Laravel repo.

## 0. What the console already uses (exists today, `/api/procurement/...`, read-only)
| Console screen | Endpoint | Used for |
|---|---|---|
| Dashboard, Reports, Finance | `GET /purchase-orders?per_page=100` | open orders, ordered value, `invoice_status` (worst `match_status`) |
| Dashboard | `GET /approvals` | `total` and its four lists (waiting for approval) |
| Finance | `GET /purchase-orders/{id}` → `invoices[]` | supplier invoice rows (number, dates, `total`, `match_status`, `payment_status`, lines). Only returned for confirmed/delivered orders |
| Products | `GET /products?search=` | item master: sku, name, category, brand, unit, selling_price, reorder_level (active only, max 200, **no stock**) |
| Audit, Dashboard | `GET /audit?entity_type&action&page&per_page` | procurement audit trail only |
| Procurement | everything in `Modules/Procurement/routes.php` | unchanged |

## 1. Sales (waiting: Dashboard, Sales & Reports)
Source: `sales_order` (one row per sold line: `order_id, product_id, qty_sold, unit_price, tot_amt, sale_date`). It has **no customer, channel, status or cost**, so none of these endpoints may return a POS/B2C split, a profit or a margin.
```
GET /api/owner/sales/summary?from=2026-11-01&to=2026-11-30
{ "from":"2026-11-01","to":"2026-11-30","revenue":317156.00,"orders":427,"units":1930,
  "average_order_value":742.75,"basis":"sum(tot_amt); orders = count(distinct order_id)" }
GET /api/owner/sales/trend?from=&to=&interval=day            -> { "points":[{"date":"2026-11-01","revenue":10450.00,"orders":14}] }
GET /api/owner/sales/top-products?from=&to=&limit=10        -> { "items":[{"product_id":12,"sku":"GR-1001","name":"Basmati Rice 5kg","units":320,"revenue":204800.00}] }
GET /api/owner/sales/by-category?from=&to=                  -> { "items":[{"category":"Grocery","revenue":...,"units":...}], "unmapped_revenue": 0.00 }
```
`average_order_value = revenue / orders`, valid only because `orders` is distinct `order_id`. `by-category` must report revenue whose product has no category as `unmapped_revenue` instead of hiding it. The console's 7/30/90-day filter just sends `from`/`to`.

## 2. Inventory (waiting: Products & Inventory, Dashboard "Inventory health")
Stock = newest `stock_ledger.current_stock` per product (the open decision "which table is the stock source" is on the ERP team's list; `inventory_batches.quantity_available` is the alternative). Reorder level = `item_master.reorder_level`.
```
GET /api/owner/inventory?search=&category=&status=in_stock|low|out&page=&per_page=
{ "data":[{"product_id":1,"sku":"GR-1001","name":"Basmati Rice 5kg","category":"Grocery","selling_price":640.00,
           "reorder_level":20,"current_stock":86,"stock_status":"in_stock","status":"active"}], "meta":{...} }
GET /api/owner/inventory/health -> { "in_stock":6,"low":3,"out":1,"total":10 }
```
`stock_status`: `out` = stock <= 0, `low` = 0 < stock <= reorder_level, else `in_stock`. Never return cost prices to this screen unless the owner needs them (`inventory_batches.unit_cost`).

## 3. Activity (waiting: Audit & Activity Logs beyond procurement)
```
GET /api/owner/activity?module=&action=&user_id=&from=&to=&q=&page=&per_page=
{ "data":[{"id":"...","at":"2026-12-04T10:05:00Z","user":{"id":2,"name":"Priya Nair"},"action":"STATUS_CHANGE",
           "module":"purchase_order","record_id":"...","summary":"Status: approved","old_values":{...},"new_values":{...}}], "meta":{...} }
```
Union of `audit_log` and `activity_log`, read-only (no write routes). Date filtering belongs on the server; the current screen can only filter the page it has loaded.

## 4. Supplier invoices and payments (waiting: Finance & Payables, optional)
The console works today through the PO endpoints above. A flat list would be better:
```
GET /api/owner/invoices?payment_status=processing|pending|paid&match_status=&from=&to=&page=
{ "data":[{"invoice_id":11,"invoice_number":"FF-9031","supplier":{"id":3,"name":"..."},"purchase_order":{"id":"uuid","po_number":"PO-2043"},
           "invoice_date":"2026-12-02","due_date":"2026-12-30","total":52000.00,"ocr_status":"completed",
           "match_status":"mismatch","match_note":"...","payment_status":"pending"}], "meta":{...} }
```
**Payments:** the console has no pay or "mark paid" action. If payment approval is built, it must be a separate human-approval endpoint with an audit-log entry, and it is out of scope here. Customer `payments` (pending COD etc.) are a different thing from supplier `invoices`.

## 5. Users and shop settings (waiting: Manage Users, Shop Settings)
Needs Sanctum login (`POST /api/login`, `GET /api/me`) first (see `LARAVEL_API_GUIDE.md`).
```
GET /api/owner/users | POST /api/owner/users | PATCH /api/owner/users/{id}   (admin only; roles admin/manager/staff; never return password_hash)
GET /api/owner/settings/shop | PUT /api/owner/settings/shop                    (no table exists yet: needs a migration proposal for the DB owner)
```

## 6. KPI definitions used by the console today
| KPI | Definition | Source |
|---|---|---|
| Waiting for approval | `approvals.total` = proposed shortlists + POs pending approval + counter-offers + reply checks | `/approvals` |
| Open purchase orders | count of POs with status draft, pending_approval, approved, sent, confirmed, dispatched, out_for_delivery; "on order" = sum of their `total_amount` | `/purchase-orders` (latest 100) |
| Invoices to check | POs whose worst non-rejected invoice `match_status` is mismatch, needs_review or not_matched | `/purchase-orders` `invoice_status` |
| Active products | number of rows returned (max 200, shown as 200+) | `/products` |
| Orders placed / Ordered value / Average order | POs with status sent, confirmed, dispatched, out_for_delivery, delivered, closed in the chosen period (by `order_date`); value = sum(`total_amount`); average = value / orders | `/purchase-orders` |
| Awaiting payment | sum of invoice `total` where `payment_status` is processing or pending | PO detail invoices |
**Not provided anywhere:** net profit, gross profit, expenses, POS-vs-B2C, forecasts, stock-out predictions, OCR confidence, fraud alerts. The data to compute them honestly does not exist yet (`DATA_MAP.md`).
