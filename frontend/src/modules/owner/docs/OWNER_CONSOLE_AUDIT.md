# Owner Console audit (live vs demo, what is real, what is local-only)

Written when the console was made truthful. Source of truth for what the backend offers: `DATA_MAP.md`, the ERP repo's `Modules/Procurement/routes.php` and `docs/schema/live_schema.md`.

## Data modes
- **Live (default).** Pages read the Laravel API (`VITE_API_URL`). If the API is down or an endpoint is missing, the page says so. There is no fallback to sample numbers.
- **Demo (`VITE_OWNER_DEMO=true`).** The built-in sample data (`data.js`, `analytics.js`) with a "Demo mode" banner. Edits are browser-only and nothing is saved or paid.

## Page by page
| Page | Live mode | Demo mode |
|---|---|---|
| Dashboard | Real: approvals, open POs + value, invoices to check, active products, PO stages, recent audit. Not connected: sales, orders, AOV, trend, top products, inventory health | sample dashboard |
| Sales & Reports | Real: procurement report (orders, ordered value, by supplier, by status, CSV). Not connected: all sales reports | sample reports |
| Products & Inventory | Real: item master list, search, sort, category filter, detail. Not connected: stock and stock status | sample CRUD (local) |
| Procurement | Unchanged module | same |
| Finance & Payables | Real: supplier invoices with match/payment status and lines. Payment is not executed. Not connected: revenue, expenses, profit | sample finance (no "mark paid") |
| Manage Users / Shop Settings | "Not connected" panel | sample, local-only |
| Audit & Activity Logs | Real: procurement audit trail, read-only | not available (needs the API) |
| AURA Assistant | `/chat/admin` + `/chat/manager`, read-only; action buttons open console tabs | same (backend decides demo data) |

## Local-only actions found (before this change)
Product add/edit/deactivate, user add/edit/deactivate, shop settings save, add expense, **mark invoice paid**, and approve/cancel PO on the old Procurement page. In live mode none of these exist. **Mark invoice paid and the old local PO approval are removed entirely** (Procurement's own workflow is the only PO approval). The rest remain only in labelled demo mode.

## Role access (unchanged, UX only; the server must enforce)
admin: all pages. manager: Products & Inventory, Procurement. staff or anything else: no access. Audit & Activity Logs is admin-only.

## Known limits
- Audit shows `audit_log` entries of procurement entity types only; the search box and dates filter the loaded page.
- PO list endpoints return at most 100 rows per call; the console says when it is showing the latest 100.
- Supplier invoices are only reachable per purchase order, so the Finance page loads the first 30 orders that have an invoice.
- The chatbot finance tools (revenue, profit, expenses, receivables) still depend on the chatbot backend's own data source; against the real ERP they will answer "not connected yet" until the contract in `OWNER_API_CONTRACT.md` exists.
