# Demand Forecast: database changes. Review for the DB owner

**Nothing here has been run.** Proposal from the Demand Forecast module. Three scripts, applied in order in the Supabase SQL Editor. Each has a rollback.

The forecast engine itself has no database access. Laravel reads `sales_order`, `stock_ledger`, `item_master` and `inventory_batches`, sends them to the engine, and saves what comes back.

## F1: fit the module's own tables for real use (`F1_apply.sql`)

Only touches `demand_forecast` and `forecast_features`, which the Demand Forecast module owns. No rows are deleted.

| Change | Why |
|---|---|
| `demand_forecast.predicted_demand`: `integer` becomes `numeric(10,2)` | A product that sells 0.4 a day was being stored as 0, so the accuracy check scored slow sellers wrongly. Existing whole numbers convert exactly. |
| Unique index on `demand_forecast (product_id, forecast_date, created_at)` | One forecast per product per day per run. Running twice for the same day replaces the rows instead of duplicating them. |
| Index on `demand_forecast (product_id, forecast_date)` | The track record looks forecasts up by product and day. |
| Unique index on `forecast_features (product_id, feature_date)` | One row per product per data day, so a re-run updates it in place. |

`forecast_features` already has the right columns (`sales_velocity`, `current_stock`, `reorder_level`, `day_of_week`, `month`, `rolling_7_days_sales`, `rolling_30_days_sales`). Each run now fills it: what the engine saw on the last day of sales.

**Before applying:** run the first block alone. Both duplicate counts must be 0. The script also stops itself if not.
**Undo:** `F1_rollback.sql`. Turning `predicted_demand` back into a whole number rounds the decimals.

## F2: one new table (`F2_apply.sql`). Needs the DB owner's approval

This is **not** on the Demand Forecast owner's list of tables, so it needs approval before anyone runs it. Nothing existing changes.

| Table | What it holds | Why |
|---|---|---|
| `forecast_runs` | The whole result the page shows, as JSON, with the day it covers, the delivery time it assumed and the four headline numbers. Laravel keeps the latest 30. | Without it the last result lives only in a cache and is lost on a clear or restart. With it the page opens instantly and old runs can be looked back on. |

The code works before F2 is applied: it keeps the last result in the cache. It starts using the table as soon as it exists.

An earlier draft of F2 also created `forecast_level_changes`, a log of reorder-level changes. The forecast no longer changes reorder levels at all (that is done elsewhere), so the table was removed from F2. If F2 was already run in that form, `F2b_drop_level_changes.sql` drops the empty table.

**Undo:** `F2_rollback.sql` drops both tables, which deletes the saved results and the change history.

## F3: decisions on reorder cards (`F3_apply.sql`). Needs the DB owner's approval

One **new** table, so the same approval applies as for F2.

| Table | What it holds | Why |
|---|---|---|
| `forecast_approvals` | One row per product per forecast day: `pending` (quantity edited, not approved yet), `approved`, or `removed`, with the quantity the person wants, what the forecast had suggested, who and when. | Each reorder card has Approve, Edit quantity and Remove. Those choices must survive a refresh and a re-run of the same day. |

Approving records a decision only. It creates no order, writes nothing to Procurement and does not change `item_master`. Procurement (ForecastService) READS rows with status approved and lists them under "From forecasting" with the approved quantity; priority and reason come from the saved run for that day. A row leaves that list once a non-rejected request exists for the product after the approval. No new table or column.

**Undo:** `F3_rollback.sql` drops the table and every decision in it.

## What is stored on every run

| Table | Rows per run | Replaced when |
|---|---|---|
| `demand_forecast` | 7 days x each product with sales history (350 for 50 products) | the same data day is run again |
| `forecast_features` | 1 per product | the same data day is run again |
| `forecast_runs` (after F2) | 1 | never; the oldest beyond 30 are removed |

Reads only: `sales_order`, `stock_ledger`, `item_master`, `inventory_batches`.
Writes: the tables above. **Nothing outside them. It never changes `item_master` or any reorder level.**
