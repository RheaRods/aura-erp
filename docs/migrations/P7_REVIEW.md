# P7: one purchase order with several items. Review for the DB owner

**Nothing here has been run.** Proposal from the Procurement module. Apply with **`docs/migrations/P7_apply.sql`** in the Supabase SQL Editor, and undo with **`P7_rollback.sql`**.

## What it does

Adds one column, `po_lines.procurement_request_id` (uuid, empty allowed, points to `procurement_requests`), plus an index, and fills it for every existing line from its order's request.

## Why

Until now every purchase order had one line, made from one request. From now on, items approved for the same supplier join one unsent order, so one order can carry several requests. Each line must remember which request it came from, so that:

- when the supplier declines, each item goes to its own next supplier;
- when one item never arrives, only that item is ordered again;
- each request is marked fulfilled when its own goods arrive.

`purchase_orders.procurement_request_id` stays as it is: it still points to the first request of the order.

## Safe before and after

- The app checks whether the column exists. **Before P7 is run, nothing changes**: one item per order, as today.
- After P7, orders start grouping items by supplier.
- No other module reads or writes this column. Accounts matches bills by `po_lines.id`, which does not change.
