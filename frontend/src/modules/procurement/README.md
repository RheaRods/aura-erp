# frontend/src/modules/procurement

The rebuilt Procurement tab. **UI only:** no Supabase client, no DB keys, no business logic. All data goes through Laravel (`/api/procurement/...`).

| Folder | What goes here |
|---|---|
| `pages/` | One screen per sub-tab: Requests, Vendor Ranking, Purchase Orders, Deliveries & Receipts, Suppliers, Approvals / Audit |
| `components/` | Presentational pieces used by those pages (tables, forms, cards) |
| `api/` | Thin calls to Laravel through the shared `api.js` (`VITE_API_URL`) |
| `hooks/` | React hooks wrapping the API calls (loading, error, refetch) |

Entry: `pages/ProcurementPage.jsx` (imported by `App.jsx`), with one empty sub-tab per screen in `pages/tabs/`. The old procurement code (direct Supabase queries) was removed in Phase 0. The only Supabase use left in the frontend is auth, in `lib/auth/CurrentUserContext.tsx`.
