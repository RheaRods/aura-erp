# VD1: review table for web-found vendors (for the DB owner)

**Nothing here has been run.** Run `VD1_apply.sql` once in the Supabase SQL Editor. It is one transaction with a preflight check.

**What it adds:** one new table, `vendor_discovery_candidates`. No existing table or column changes.

**Why:** the team decided web-found vendors need manager approval before they exist as suppliers. Until then they sit here, tied to the procurement request that triggered the search.

| Column group | Meaning |
|---|---|
| `request_id`, `search_round` | Which procurement request, and which search (round 2 = after 3 declines) |
| `name`, `domain`, `website`, contact fields | What the web search found. `domain` is the normalised host, used to avoid duplicates and to honour the exclusion list |
| `quoted_price`, `product_match_score`, `evidence` | Listed price and match quality, plus delivery info, ratings and certifications, each with a source URL. Missing facts stay empty, never guessed |
| `is_sample` | True for built-in sample data. A DB check stops a sample row from ever being approved |
| `status`, `reviewed_by`, `reviewed_at`, `review_comment` | The human decision (`pending_review` / `approved` / `rejected`) |
| `supplier_id` | Filled when approved: the `suppliers` row Laravel created |

**Safety rules built into the table**
- `vdc_no_sample_approval`: a sample row can't be approved.
- `vdc_approved_has_supplier`: an approved row must point at its supplier.
- One row per (request, website): no duplicates.
- Deleting a supplier that came from a search is blocked (`on delete restrict`).

**On approval (done by Laravel, not SQL):** insert into `suppliers` (`source = 'discovered'`) and `supplier_products` (`quoted_price`, `product_match_score`, `source = 'web'`), then set `status = 'approved'` and `supplier_id`. Rhea's ranking reads those tables, so the vendor appears in the next candidate list automatically.

**Questions for you**
1. OK to add foreign keys from this table to `procurement_requests`, `suppliers` and `user_profiles`?
2. Rhea: the audit log will use `entity_type = 'procurement_request'` with new action names (`VENDOR_DISCOVERY_SEARCHED`, `_APPROVED`, `_REJECTED`), so her `audit_log` check needs no change. Fine?

**Rollback:** `VD1_rollback.sql` drops the table. It refuses to run if any approved rows exist.
