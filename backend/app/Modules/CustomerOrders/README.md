# CustomerOrders (B2C): the customer app's API

Owner: **Akancha**. The Flutter customer app (repo `aura-customer-app`) talks only to these routes, never to the database.
The full contract is the "B2C API contract for the customer app" doc.

## What is here so far (PR 2, step 1)

| Route | What it does |
|---|---|
| `GET /api/customer/categories` | `{"data": [{"name", "product_count"}]}`: categories that have something to sell |
| `GET /api/customer/products?search=&category=&page=` | 20 a page, `{"data": [product], "meta": {"page", "per_page", "total"}}` |
| `GET /api/customer/products/{product_id}` | `{"product"}`, or 404 `not_found` |

All three need a **customer** token. Sign-in (`request-otp`, `verify-otp`, `me`, `logout`) comes in the next step, then orders.

## Rules this module keeps

- **Read only so far.** It reads `item_master` and `stock_ledger`, and `stock_reservations` once B2C1 exists. It writes nothing.
- **Never writes `stock_ledger`**, `sales_order`, `blocked_stock` or `inventory`.
- **Free stock** = `current_stock` of the latest `stock_ledger` row minus active holds (`Services/StockAvailability.php`). Before the DB owner runs B2C1 there are no holds, so free = `current_stock`.
- `in_stock` = more than 5 free, `low` = 1 to 5 (with `available_qty`), `out_of_stock` = 0. Only `status = 'active'` products with a price are listed.
- **Its own sign-in guard, `customer`**, added in `CustomerOrdersServiceProvider` (no change to `config/auth.php`). Customer tokens are refused on staff routes, and staff tokens on customer routes. Both are tested.
- Errors always look like `{"error", "message", "details"?}`; a 422 has `details.field`.

## Files

- `CustomerOrdersServiceProvider.php`: routes under `/api/customer`, the `customer` guard and middleware
- `Models/Customer.php`: the existing `customers` table
- `Services/Catalog.php`, `Services/StockAvailability.php`: products, categories, free stock
- `Controllers/CatalogController.php`, `Requests/ProductListRequest.php`
- `Support/ApiError.php`, `Support/Money.php`
- Tests: `tests/Feature/CustomerOrders/` (own in-memory SQLite copies of the tables, never the shared database)

The only shared file changed is `bootstrap/providers.php` (one line to register the module).
