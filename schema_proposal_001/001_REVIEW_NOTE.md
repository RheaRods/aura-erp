# Schema proposal 001: decisions on new-product ideas

**Table:** `inventory_opportunities` (Trend Analyzer). **Status:** proposal, NOT applied.
**Files:** `001_inventory_opportunities_decision.apply.sql`, `001_inventory_opportunities_decision.rollback.sql`

## Why
The Trend Analyzer finds new-product ideas (for example "sweets" before Goa Liberation Day). A new product
must not be added, ordered or sourced until a person approves it. `inventory_opportunities` has no place to
record that decision. Reorder suggestions for existing products do not need this: `ai_recommendations`
already has status, edited flag, rejection reason and JSON history.

## What changes
Five columns are added. No existing column, row or constraint is changed or removed.

| Column | Type | Purpose |
|---|---|---|
| `decision_status` | varchar(30), NOT NULL, default `pending` | pending / approved / rejected / ignored (CHECK constraint) |
| `decided_by` | varchar(100) | who decided (typed name until login exists) |
| `decided_at` | timestamp | when |
| `decision_note` | text | reason or comment |
| `decision_history` | jsonb, default `[]` | every decision, in order |

The column is called `decision_status`, not `status`, because the table already has `inventory_status`
(stock situation) and two "status" columns next to each other would be confusing.

## Risk
- Adding a column with a constant default is metadata-only in PostgreSQL 11+, so no long lock or table rewrite.
- Existing rows become `pending`. Nothing else reads these columns yet.
- Rollback drops the columns and any decisions in them (export query is in the rollback file).

## Tested
Apply, apply a second time (idempotent), a bad value (`sent`) rejected by the CHECK constraint, and rollback,
all on a scratch PostgreSQL 16 with the table shape from the live column list. NOT tested on the shared
Supabase database.

## Not included (open questions for the DB owner)
- Approved quantity: a new idea has no quantity. Procurement decides that when it creates the PO.
- Any other columns your handoff spec asks for on this table. I have not seen that spec.
- Whether `decided_by` should become a user id once login exists.

## What happens after it is applied
Laravel gets approve / reject / ignore endpoints for ideas, the same rules and history as reorder suggestions.
An approved idea only moves to the approved list for Procurement. No product, SKU, supplier or PO is created.
