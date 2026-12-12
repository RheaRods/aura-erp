# Owner console

The owner's view of the shop: sales, stock, purchase orders, invoices and activity. It is one page in the ERP menu
("Owner console", visible to admins only) with one tab per job, the same way Procurement and OCR are built.

Everything here is read-only and shows real data from the Laravel Owner API
(`backend/app/Modules/Owner`, routes under `/api/owner`). Nothing on these pages is made up.

## Folders

| Folder | What is in it |
|---|---|
| `pages/` | `OwnerPage.jsx` (the tabs) and one page per tab |
| `components/` | The look of the console: cards, tables, charts, empty and error states |
| `hooks/` | `useOwnerData.js`: loads each screen's data and refreshes it |
| `api/` | `ownerApi.js`: the only file that talks to the Owner API |
| `utils/` | `csv.js`: download a table as a spreadsheet file |
| `docs/` | Notes written while building the console |

## Tabs

| Tab | Data |
|---|---|
| Dashboard | Sales, stock health, purchase orders waiting, latest activity |
| Sales & Reports | `/api/owner/sales/*` |
| Products & Inventory | `/api/owner/inventory`, `/inventory/health` |
| Finance & Payables | Purchase orders and invoices from the Procurement module |
| Audit & Activity | `/api/owner/activity` |
| Manage Users | Not connected yet: needs a users API (list, create, change role) |
| Shop Settings | Not connected yet: needs a settings API |

Procurement is not a tab. It is its own page in the ERP menu, and links here open it.

## Reused, not copied

- Cards, tables and charts come from `modules/procurement/components`; data loading from `modules/procurement/hooks/useApi`.
- The signed-in user and role come from `lib/auth/CurrentUserContext`; requests go through `lib/api.js`.
- The chat window is Rhea's `components/ui/AssistantChat.jsx`, shown once, on this page.

## Access

- The menu item and the page are admin-only, which is only a convenience. The server must refuse other roles itself.
- The Owner API is guarded by `auth:sanctum` + `role:admin`: each signed-in person is checked on the server.
  `lib/api.js` sends the login token automatically, so `api/ownerApi.js` sends no access code.
- After an admin signs in, `App.jsx` opens the Owner console first. Other roles start on the dashboard.

## Needs `recharts`

The charts use the `recharts` package. This page is loaded only when opened, so other pages are not slowed down.
