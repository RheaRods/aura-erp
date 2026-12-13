# AURA ERP: rules for every Claude session

Supermarket ERP built by a student team. React (`frontend/`) → Laravel (`backend/`) → shared Supabase database, plus a Python AI service (`agents/`). How to run it: `SETUP.md`. How it goes online: `DEPLOY.md`.

**First, find out who you are working for and on which module. If it isn't clear, ask.** Only change that person's module.

| Person | Module | Where |
|---|---|---|
| Rhea | Procurement | `backend/app/Modules/Procurement`, `frontend/src/modules/procurement`, `agents/procurement` |
| Tanvi | Trend analyser and forecasting | not in this repo yet; tables `ai_recommendations`, `inventory_opportunities`, `trend_insights`, `demand_forecast` |
| Britnie | Accounts / Invoices | `frontend/src/pages/Accounts.jsx` (demo for now); tables `invoices`, `invoice_line_items` |
| Akancha | Vendor discovery | not in this repo yet; tables `suppliers`, `supplier_products`, `supplier_order_history` |
| Aakanksha | B2C customer app, Orders (approval) and delivery | `backend/app/Modules/CustomerOrders`, `frontend/src/modules/customer-orders`, `mobile/`; proposed tables (`docs/migrations/B2C1_*`) `customer_orders`, `customer_order_items`, `stock_reservations`, `customer_order_events` |

## Branches
- Never commit to `main`: it is the live site. Each person has their own branch and merges through a GitHub pull request.
- `procurement-rebuild` is Rhea's. Anyone else starts a new branch from `main`, e.g. `forecasting`.
- Check `git branch --show-current` and `git status` before changing anything. If the folder has someone else's unsaved work, stop and tell the user. Two people on one PC need two copies of the project folder.

## Shared database
- Everyone uses the same real database. Never run `migrate`, `migrate:fresh`, `db:seed` or test data against it. Write table changes as SQL for the database owner to run.
- Don't change another module's tables. Agree with its owner first.
- Procurement reads the forecasting, supplier and invoice tables above. Renaming or removing their columns breaks it: tell Rhea first.

## Secrets
- Never commit, print or share `.env` files, `*.local` files, passwords or API keys.
- Don't switch on real supplier emails. Test emails go to the test inbox.

## Look
- Every page must look like the Dashboard and Procurement. Before any UI work, read `DESIGN.md` and start from `docs/design/ExamplePage.jsx`.
- Use the shared parts and colours listed there. Don't add another font, colour set or UI library.

## Adding a module
- Follow the Procurement layout: own folder `backend/app/Modules/<Name>`, `frontend/src/modules/<name>` and `agents/<name>`. The agents folder never talks to the database; Laravel does.
- Shared files (`App.jsx`, `Sidebar.jsx`, `agents/main.py`, `vercel.json`): change as little as possible, and say so in the pull request.
- Run the tests before pushing: `php artisan test` in `backend/`, `pytest` in `agents/`, `npm run build` in `frontend/`.
