# backend/app/Modules/Owner

Read-only reports for the **Owner Console** (the `aura-chatbots` frontend). **It never writes**: every statement is a `SELECT`,
every route is `GET`, and it has no migrations. It reads tables other modules own (`sales_order`, `item_master`, `stock_ledger`,
`audit_log`, `activity_log`, `user_profiles`) and changes none of them.

Loaded by `OwnerServiceProvider` under `/api/owner` (added to `bootstrap/providers.php`). Guards: `api`, `auth:sanctum`
(the person must be signed in through `POST /api/auth/login`), then `role:admin` (alias from the Auth module). Not signed in gets 401;
a manager or staff member gets 403. There is no access code and no shared acting user (`PROCUREMENT_ACTING_ROLE` is not used here).

| Endpoint | Query | Answers |
|---|---|---|
| `GET /sales/summary` | `from`, `to` (YYYY-MM-DD, default last 30 days, max 366 days) | `revenue`, `orders`, `units`, `average_order_value`, and the same for the `previous` period of equal length |
| `GET /sales/trend` | `from`, `to`, `interval=day\|week\|month` | `points[]` `{date, revenue, orders, units}`, no gaps (weeks start Monday) |
| `GET /sales/top-products` | `from`, `to`, `limit` (1-50), `order_by=revenue\|units` | `items[]` `{product_id, sku, name, category, units, revenue}` |
| `GET /sales/by-category` | `from`, `to` | `items[]` `{category, revenue, units, orders}` and `unmapped_revenue` (products with no category) |
| `GET /inventory` | `search`, `category`, `stock_status=in_stock\|low\|out\|unknown`, `include_inactive`, `sort=name\|sku\|price\|stock\|reorder`, `dir`, `page`, `per_page` (max 100) | `data[]` + `meta` |
| `GET /inventory/health` | `include_inactive` | `{in_stock, low, out, unknown, total}` |
| `GET /activity` | `module`, `action`, `source=audit_log\|activity_log`, `user_id`, `q`, `from`, `to`, `page`, `per_page` | `data[]` + `meta`: `audit_log` and `activity_log` as one newest-first timeline |

## Definitions (the numbers must mean one thing)
* **Revenue** = `SUM(tot_amt)`, using `qty_sold x unit_price` on a line where `tot_amt` is empty. **Orders** = `COUNT(DISTINCT order_id)`
  (a sale is one row per sold *line*). **Average order value** = revenue / orders, `null` when there are no orders.
* A day range includes both end dates: `from 00:00` up to the end of `to`.
* **Stock** = `current_stock` of the **newest** `stock_ledger` row of the product (newest `transaction_date`, then highest `ledger_id`;
  a NULL date sorts last). Status: no ledger row = `unknown` (never guessed as out of stock); `<= 0` = `out`; `<= reorder_level` = `low`; else `in_stock`.
  If the team picks another stock source, only the `latest` CTE in `Services/InventoryReport.php` changes.
* Products shown are `item_master.status = 'active'` unless `include_inactive=1`.
* Times in `/activity` are UTC ISO-8601. `activity_log.created_at` has no time zone and is read as UTC.

## Not provided, on purpose
No profit, margin, expenses, POS-vs-B2C split or forecast: `sales_order` has no cost, customer or channel, and there is no expenses table.
No endpoint edits or deletes anything, including the logs. Supplier invoices and payments are **not** here: use `/api/ocr/invoices`.

## Tests
* `tests/Unit/Owner/*`: date periods, stock status. Plain PHP, no database.
* `tests/Feature/Owner/OwnerAccessTest.php`: signed-in admin only (401 / 403 otherwise), every route GET-only, bad input is a 422. No database.
* The SQL was also run on a real PostgreSQL 16 with the live column types and a fixture whose expected numbers were worked out
  independently (boundary times, a NULL `tot_amt`, an order with two lines, blank and NULL categories, tied and NULL stock dates,
  `%` and `_` in a search, a non-UTC session time zone): 47 checks. The fixture and runner are not part of this module.
