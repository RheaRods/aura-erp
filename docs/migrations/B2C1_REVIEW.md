# B2C1: customer orders, stock holds and order history. Review for the DB owner

**Run on the shared database on 30 December 2026** by Akancha, with Britnie's OK (DB owner), from the Supabase SQL Editor with "Run and enable RLS". The four tables exist, empty, with Row Level Security on. Proposal from the B2C customer orders module (Aakanksha). Apply with **`docs/migrations/B2C1_apply.sql`** in the Supabase SQL Editor, and undo with **`B2C1_rollback.sql`**.

## What it does

Adds **four new tables**. No existing table, column, enum, constraint or row is changed.

| New table | What it holds |
|---|---|
| `customer_orders` | One row per order from the customer app: customer, status, delivery or pickup, payment method and whether it is paid, address and phone as typed at checkout, total, the manager's decision, and who took it out for delivery |
| `customer_order_items` | The lines of an order. Product name and price are copied at checkout |
| `stock_reservations` | Stock held for each line until the order is rejected, cancelled or sold |
| `customer_order_events` | Insert-only history: who placed, approved, rejected, delivered or got paid for an order, and when |

## Why

Customers order from the new phone app. Nothing is confirmed until the store manager approves it on the web Orders page. Meanwhile the stock must be held, so two customers cannot buy the last unit. Delivery staff then mark each order as on the way, delivered or not delivered, and record cash on delivery as paid.

`sales_order` is not used: it has POS-style lines with no customer or status, and it is not ours. `delivery_tracking` is not used: its `delivery_ref_type` enum cannot take a new type. `audit_log` is not used: its `entity_type` CHECK cannot take a new type. `payments` is not used yet (see "Open decisions").

## Statuses

Text plus a CHECK, like Procurement does it. The names come from the existing `delivery_status`, `payment_method` and `payment_status` enums. The enums themselves are not used or changed.

- **Order:** `ordered` → `confirmed` or `rejected` (manager), or `cancelled` (customer, only while `ordered`). Delivery: `confirmed` → `out_for_delivery` → `delivered` or `not_delivered`. Pickup: `confirmed` → `ready_for_pickup` → `delivered`.
- **Payment method:** `cod` (cash on delivery) or `pos_instore` (pay at the store). No UPI or card yet.
- **Payment status:** `pending`, `paid`, `failed`, `refunded`.

The database also refuses a rejection without a reason, an approval without the manager's name and time, "paid" without a time, a delivery without an address, and a pickup order going "out for delivery".

## How stock is counted, and why nothing is counted twice

- **Available to sell** = `current_stock` of the product's latest `stock_ledger` row (highest `ledger_id`) **minus** its `active` rows in `stock_reservations`.
- Placing an order adds an `active` hold. Reject and cancel release it. After a failed delivery, only the manager releases it.
- **The B2C module never writes `stock_ledger`.** Approving and delivering keep the hold `active`, so the goods stay out of "available" until the sale is posted.
- The sale (`SALE` row) is to be posted by the owner of `StockPostingService`, when that has been agreed. In the same transaction, the hold is set to `fulfilled` with `fulfilled_ledger_id` = the new ledger row. Because `fulfilled_ledger_id` is UNIQUE and a fulfilled hold no longer counts, a sale can never be taken off twice.

## What the app will do to existing tables (no schema change)

| Table | What | Why |
|---|---|---|
| `customers` | **INSERT** a row (`phone`, `otp_verified = true`) the first time a phone number signs in. **UPDATE** `otp_verified`, `name`, `address` on that customer's own row | Phone and OTP sign-in. **Please OK this:** `customers` has no owner listed |
| `personal_access_tokens` | INSERT and DELETE customer sign-in tokens, with `tokenable_type = App\Modules\CustomerOrders\Models\Customer` | The same Sanctum table staff sign-in uses. Staff tokens are never touched, and customer tokens cannot open staff pages |
| `item_master`, `stock_ledger`, `users` | **Read only** | Products and prices, stock, and the manager's or delivery person's name |

Not touched at all: `sales_order`, `payments`, `inventory`, `blocked_stock`, `delivery_tracking`, `delivery_partners`, `invoices`, `invoice_line_items`, and every Procurement, forecasting and supplier table.

## Row Level Security

All four tables have RLS **on, with no policies**. Supabase's public anon and authenticated keys therefore cannot read or change them, so customers' phone numbers and addresses cannot be read straight from Supabase. Laravel connects as the tables' owner, which RLS does not block. The customer app only ever talks to Laravel.

If Laravel ever gets "permission denied" on these tables, it is connecting as a different database user: tell Akancha.

## Links to other tables (foreign keys)

The new tables point to `customers`, `item_master`, `users` and `stock_ledger`. Nothing is added to those tables. The effect on them: a customer, product, user or ledger row that an order uses **can no longer be deleted** (`ON DELETE RESTRICT`). Ledger rows are never deleted anyway (`StockPostingService` only adds rows).

## Read-only checks before running

These were last checked in `docs/schema/live_schema.md` of 2 Dec. Please run them in the SQL editor first. Each should return what is written next to it.

```sql
-- 1. the four tables do not exist yet: 0 rows
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('customer_orders','customer_order_items','stock_reservations','customer_order_events');

-- 2. the keys the new tables point to: 4 rows, all integer
SELECT table_name, column_name, data_type FROM information_schema.columns
WHERE table_schema = 'public' AND (table_name, column_name) IN
  (('customers','customer_id'),('item_master','product_id'),('users','user_id'),('stock_ledger','ledger_id'));

-- 3. the stock types in use: today RESTOCK, SALE, OPENING_STOCK
SELECT DISTINCT transaction_type FROM public.stock_ledger;
```

## Safe before and after

- Before B2C1 is run, the B2C module stays off: its routes answer "orders are not set up yet" and write nothing.
- After B2C1, no other module reads or writes these tables. Every other page works as before.
- Tested on a throwaway local PostgreSQL 16 copy of the four tables it points to (not the shared database): apply, every CHECK, a second apply (fails and changes nothing), rollback, and apply again.

## Rollback

`B2C1_rollback.sql` drops the four tables, **and every order in them**. Check `SELECT count(*) FROM public.customer_orders;` first. It touches no other table. Two optional, commented-out lines are left for the owner to decide: removing customer sign-in tokens, and the `customers` rows the app added. The script does not remove those rows, because they cannot be told apart from other customers.

## Open decisions (not in this proposal)

- **`payments`:** no owner and no FK. No row is written until the DB owner decides how it should link to orders. Payment state stays on `customer_orders` meanwhile.
- **`StockPostingService`:** no agreed owner. Posting the `SALE` row and fulfilling holds waits for that owner.
