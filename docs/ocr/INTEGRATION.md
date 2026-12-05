# OCR: what was added to the project, and the 3 small edits

Everything new sits next to Rhea's modules. Nothing of hers is moved or replaced.

```
backend/app/Modules/Ocr/            NEW  provider, routes, Controllers, Models (Invoice, InvoiceLineItem), Requests, Services (match rules, duplicate check, save), Exceptions
agents/ocr/                         NEW  README only for now (the Groq reader still runs on Supabase, see below)
backend/tests/Unit/Ocr/             NEW  ThreeWayMatcherTest.php
frontend/src/modules/ocr/           NEW  pages, components, hooks, api/ocrApi.js, utils, ocr.css
docs/migrations/invoice_*           NEW  invoice_apply.sql, invoice_rollback.sql, invoice_REVIEW.md (already run on aura-erp)
docs/ocr/parse-invoice/             NEW  copy of the Groq reader that is deployed on Supabase (to move into agents/ocr later)
```

## The 3 small edits in shared files
1. `backend/bootstrap/providers.php` - add ONE line next to the Procurement provider:
   `App\Modules\Ocr\OcrServiceProvider::class,`
2. `backend/.env` (and the same 3 lines, empty, in `backend/.env.example`):
   ```
   OCR_PARSE_URL=https://umtvtgrmfeuwenjbycxp.supabase.co/functions/v1/parse-invoice
   OCR_PARSE_KEY=<Publishable key of aura-erp>
   OCR_MIDDLEWARE=
   ```
3. `frontend/src/pages/Accounts.jsx` (Britnie's own page) - a tab "Upload Invoice (OCR)" that renders `<OcrPage />`.

## Check
* `php artisan route:list --path=api/ocr` shows 13 routes.
* `php artisan test tests/Unit/Ocr` passes.  `npm run build` in `frontend` passes.
* Upload a bill, pick supplier + PO, Confirm & Save, then look at `invoices` / `invoice_line_items` in Supabase.

## Not built yet
agents/ocr (the Groq reader in Rhea's agents style), waiting table + follow-up PO, staging table for new products, damaged-goods
decisions, inventory update, approval / dispute status, activity_log events, GST per client, roles (Policies).
