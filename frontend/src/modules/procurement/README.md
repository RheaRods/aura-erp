# frontend/src/modules/procurement

The rebuilt Procurement tab. **UI only:** no Supabase client, no DB keys, no business logic. All data goes through Laravel (`/api/procurement/...`).

| Folder | What goes here |
|---|---|
| `pages/` | One screen per sub-tab: Requests, Vendor Ranking, Purchase Orders, Deliveries & Receipts, Suppliers, Approvals / Audit |
| `components/` | Presentational pieces used by those pages (tables, forms, cards) |
| `api/` | Thin calls to Laravel through the shared `api.js` (`VITE_API_URL`) |
| `hooks/` | React hooks wrapping the API calls (loading, error, refetch) |

The old code (`src/pages/Procurement.tsx`, `src/components/procurement/`, `src/lib/procurement/`) still runs the current tab. It gets removed in Phase 0 once these pages replace it.
