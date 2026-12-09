# backend/app/Modules/Ocr

The Invoice OCR module on the Laravel side. **The browser never talks to Supabase.** The frontend calls
`/api/ocr/...`, this module reads and writes the team database (the same Postgres connection Rhea's
Procurement module uses) and runs every rule.

| Folder / file | What it does |
|---|---|
| `routes.php` | The API (below), loaded under `/api/ocr` by `OcrServiceProvider` |
| `OcrServiceProvider.php` | Registers routes + `config.php` (add it to `bootstrap/providers.php`) |
| `config.php` | `OCR_MIDDLEWARE`, `OCR_PARSE_URL`, `OCR_PARSE_KEY`, allowed PO statuses |
| `Controllers/` | `LookupController` (lists), `ScanController` (step 1), `InvoiceController` (save, list, edit, re-check, reject) |
| `Requests/` | Validation of what the browser sends |
| `Services/ThreeWayMatcher.php` | The 3-way match rules (port of `frontend/src/modules/ocr/utils/match.js`, same answers on 400 test cases) |
| `Services/PoLineService.php` | Suppliers, POs, PO lines with received / damaged / already billed (rejected bills not counted) |
| `Services/DuplicateService.php` | Duplicate bill check: same number ignoring spaces/capitals, same April–March year, rejected ignored |
| `Services/InvoiceService.php` | Save (match + totals + payment status), list, update, re-check, reject / reopen, delete |
| `Services/ParseClient.php` | Sends the OCR text to the `parse-invoice` Edge Function (Groq). Later this can move into PHP. |
| `Exceptions/OcrException.php` | A user-readable error that becomes a JSON error (409 duplicate, 422 ...) |
| `Models/ Policies/ Jobs/ Mail/` | Empty for now (waiting table, supplier mail, roles come at integration) |
| `Database/migrations/` | **Proposals only.** The DB is the team's shared Supabase. Never run `migrate` against it. |

## API (all under `/api/ocr`)

| Method + path | What |
|---|---|
| `GET /suppliers` · `GET /suppliers/{id}/purchase-orders` · `GET /purchase-orders/{uuid}/lines` | Lists for the screens |
| `POST /scan` `{ocr_text}` | Step 1: rows read from the bill (nothing saved) |
| `GET /invoices/lookup?bill_number=&bill_date=&supplier_id=` | Already saved? |
| `POST /invoices` | Step 3: save. Runs the match, fills `product_id`, match columns, payment status. 409 if duplicate |
| `GET /invoices` · `PUT /invoices/{id}` | History · save corrected rows |
| `POST /invoices/{id}/recheck` · `/reject {reason}` · `/reopen` · `DELETE /invoices/{id}` | Re-check match, reject, reopen, delete |

Rules that stay in code, never in AI: the 3-way match, rate and quantity checks, totals check, duplicate check.

## Tested how (no Laravel in the sandbox where this was written)
* `ThreeWayMatcher` gives the same notes/status/₹ excess as the screen's `match.ts` on 400 random cases.
* `InvoiceService`, `PoLineService`, `DuplicateService` ran end to end on a real PostgreSQL 16 through a small stand-in for `DB::table()`.
* Controllers, Requests, routes and the provider were syntax-checked only. **First real run is inside Rhea's Laravel** - see `docs/ocr/INTEGRATION.md`.
