# CustomerOrders (B2C): the customer app's API

Owner: **Akancha**. The Flutter customer app (repo `aura-customer-app`) talks only to these routes, never to the database.
The full contract is the "B2C API contract for the customer app" doc.

## What is here (PR 2, steps 1 to 3)

| Route | What it does |
|---|---|
| `POST /api/customer/auth/request-otp` | `{"phone"}` (10 digits) → `{"sent": true}`. Test mode: no SMS is sent |
| `POST /api/customer/auth/verify-otp` | `{"phone", "otp", "device_name"}` → `{"token", "customer", "is_new"}`; 422 `wrong_code` |
| `GET /api/customer/me`, `PATCH /api/customer/me` | `{"customer"}`; PATCH takes `{"name"?, "address"?}`, never the phone |
| `POST /api/customer/auth/logout` | 204; ends only this phone's sign-in |
| `POST /api/customer/orders` | Places an order and holds its stock: 201 `{"order"}`; 200 with the same order when `client_ref` is retried; 409 `not_enough_stock`; 422 `client_ref_reused` |
| `GET /api/customer/orders?page=` | Your orders, newest first, 20 a page, without lines and history |
| `GET /api/customer/orders/{order_id}` | One of your orders with lines and history; 404 for anyone else's |
| `POST /api/customer/orders/{order_id}/cancel` | `{"reason"?}`; only while `ordered`, else 409 `cannot_cancel`. Releases the holds |
| `GET /api/customer/categories` | `{"data": [{"name", "product_count"}]}`: categories that have something to sell |
| `GET /api/customer/products?search=&category=&page=` | 20 a page, `{"data": [product], "meta": {"page", "per_page", "total"}}` |
| `GET /api/customer/products/{product_id}` | `{"product"}`, or 404 `not_found` |

Everything except `request-otp` and `verify-otp` needs a **customer** token, which lasts 30 days.

**Until the DB owner runs B2C1**, the four order routes answer 503 `orders_not_set_up` ("Ordering opens soon") and write nothing. Sign-in, products and categories work before that.

## Sign-in is test mode only

There is no SMS provider. Sign-in accepts one 6-digit test code, set as `B2C_TEST_OTP` in **your own** `backend/.env`. It is told in person and never written in the repo, a doc or a chat. With no code set, or when `APP_ENV=production`, both sign-in steps answer 503 `sign_in_unavailable`. Each phone number gets 5 tries a minute on each step, then 429 `too_many_tries`.

When a real SMS provider is agreed, only `Services/OtpCheck.php` changes (plus a SQL proposal for a codes table).

## Rules this module keeps

- **Reads** `item_master` and `stock_ledger`, and `stock_reservations` once B2C1 exists.
- **Orders** write only the four B2C1 tables: `customer_orders`, `customer_order_items`, `stock_reservations` (holds) and `customer_order_events` (history, insert only). Placing is one transaction: all or nothing. On Postgres each product is locked (`pg_advisory_xact_lock`, ascending product order) while its stock is counted, so two people cannot both buy the last one.
- **Nothing is confirmed here:** an order waits as `ordered` for a manager (the Orders tab, next PR).
- **Prices come from `item_master`**, never from the app; totals are worked out in whole paise.
- **Writes also** `customers` (a row the first time a number signs in; `otp_verified`, `name`, `address` of that customer's own row) and `personal_access_tokens` (customer tokens, made at sign-in and deleted at sign-out). This is what the B2C1 review asks the DB owner to OK.
- **Never writes `stock_ledger`**, `sales_order`, `blocked_stock` or `inventory`.
- **Free stock** = `current_stock` of the latest `stock_ledger` row minus active holds (`Services/StockAvailability.php`). Before the DB owner runs B2C1 there are no holds, so free = `current_stock`.
- `in_stock` = more than 5 free, `low` = 1 to 5 (with `available_qty`), `out_of_stock` = 0. Only `status = 'active'` products with a price are listed.
- **Its own sign-in guard, `customer`**, added in `CustomerOrdersServiceProvider` (no change to `config/auth.php`). Customer tokens are refused on staff routes, and staff tokens on customer routes. Both are tested.
- Errors always look like `{"error", "message", "details"?}`; a 422 has `details.field`.

## Files

- `CustomerOrdersServiceProvider.php`: routes under `/api/customer`, the `customer` guard and middleware
- `Models/Customer.php`: the existing `customers` table
- `Services/Catalog.php`, `Services/StockAvailability.php`: products, categories, free stock
- `Services/PlaceOrder.php`, `Services/CancelOrder.php`, `Services/OrderView.php`, `Services/OrderTables.php`: orders
- `Support/OrderText.php`: every label the customer sees, from the contract
- `Controllers/CatalogController.php`, `Controllers/CustomerAuthController.php`, `Services/OtpCheck.php`
- `Requests/`: one class per form; `ApiFormRequest` gives every 422 its `details.field`
- `Support/ApiError.php`, `Support/Money.php`
- Tests: `tests/Feature/CustomerOrders/` (own in-memory SQLite copies of the tables, never the shared database)

The only shared file changed is `bootstrap/providers.php` (one line to register the module).
