# P2a: request types (reorder / new item). Review for the DB owner

**Nothing here has been run.** Proposal from the Procurement module. Apply with **`docs/migrations/P2a_apply.sql`** in the Supabase SQL Editor, and undo with **`P2a_rollback.sql`**. The source migration is `backend/app/Modules/Procurement/Database/migrations/2026_12_02_000001_add_request_type_and_sources_to_procurement_requests.php`.

## Why

Procurement requests come from Tanvi's forecasting module in two shapes:

| Type | Comes from | What we know |
|---|---|---|
| **reorder** | `ai_recommendations` | An existing product: `product_id` → `item_master` |
| **new_item** | `inventory_opportunities` | A product we've **never stocked**: only `product_name` (no `item_master` row yet) |

Today `procurement_requests` can't tell the two apart, can't say which forecast row a request came from, and has nowhere to describe a new item.

## What changes: `procurement_requests` only

| Column | Type | Plain words |
|---|---|---|
| `request_type` | `text NOT NULL DEFAULT 'reorder'` + CHECK `reorder` / `new_item` | What kind of request this is. **Every existing request becomes `reorder`.** |
| `source_recommendation_id` | `integer`, nullable → `ai_recommendations(recommend_id)` **ON DELETE SET NULL** | Which reorder recommendation the request was made from |
| `source_opportunity_id` | `integer`, nullable → `inventory_opportunities(opportunity_id)` **ON DELETE SET NULL** | Which new-item opportunity the request was made from |
| `category`, `brand`, `unit_of_measure` | `text`, nullable | Describe a new item that has no `item_master` row yet (same meaning as the `item_master` columns) |

Plus indexes on `request_type` and the two source columns.

**Unchanged:** `product_id` stays nullable, since new items have none. `ai_recommendations` and `inventory_opportunities` are **only referenced**. **`ON DELETE SET NULL`** means deleting a forecast row in Tanvi's module is never blocked; the request just loses its link.

## Safety

| | |
|---|---|
| Apply | One transaction (all or nothing); 10 s lock timeout; stops without changes if already applied or if the forecast tables are missing |
| Rollback | One transaction; **refuses while any `new_item` request exists** (they'd lose their product description); drops only the columns above |
| Existing data | Untouched; existing rows get `request_type = 'reorder'` from the default |
| Laravel | `migrate` stays locked on the shared DB; this SQL doesn't use Laravel's `migrations` table |

## Checked in code, not in the DB (on purpose)

- A `reorder` request needs a `product_id`, and a `new_item` needs a `product_name`. That's enforced by the request form validation, not by a CHECK, because the legacy rows (pharmacy and IT demo data) have no `product_id` and would fail a CHECK.
- "Each forecast row becomes at most one *open* request" is checked by the service, not by a unique index, so a rejected request can be re-created from the same forecast.

## Decisions (2026-12-01)

1. **Foreign keys into Tanvi's tables** (`ON DELETE SET NULL`): **OK, pending Tanvi's confirmation.**
2. **Procurement never writes to Tanvi's tables.** A forecast row counts as "used" when a procurement request points at it through `source_recommendation_id` / `source_opportunity_id`. Nothing in `ai_recommendations` or `inventory_opportunities` is updated.
