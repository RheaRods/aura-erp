# Setting up the Invoices / OCR module

Everything a teammate has to do after pulling this branch. Ten minutes, most of it waiting.

Owner of this module: **Britnie**. Ask her before changing anything under `app/Modules/Ocr/`.

---

## 1. Install the new dependencies

This branch adds **two** packages, one each side. Run both after pulling.

```bash
cd backend
composer install

cd ../frontend
npm install
```

| Package | Side | What it is for |
|---|---|---|
| `webklex/php-imap` ^6.2 | backend | reading supplier replies out of the shop's mailbox |
| `tesseract.js` ^7.0 | frontend | reading the text off a scanned bill |

Nothing else was added, updated or removed. The composer install reported `1 install, 0 updates,
0 removals`, so no package you already had moved version.

Skip them and you get `Class "Webklex\PHPIMAP\ClientManager" not found` the first time anything touches
the mailbox, and a failed import for `tesseract.js` as soon as the Scan page loads.

---

## 2. Run the database migrations

They live in `docs/migrations/` and are **plain SQL, run by hand in the Supabase SQL editor**. Do not run
`php artisan migrate` — the database is shared, and the module migrations in `Database/migrations/` are
proposals, not something to apply automatically.

Run these in order. Each one is wrapped in a transaction, so if anything fails nothing is applied, and each
is safe to run twice.

| # | File | What it adds |
|---|------|--------------|
| 1 | `invoice_apply.sql` | the invoice tables |
| 2 | `invoice_details_apply.sql` | the extra invoice columns |
| 3 | `invoice_approval_apply.sql` | the approval and payment columns |
| 4 | `delivery_exceptions_apply.sql` | cases, commitments, emails, blocked stock, tolerance |
| 5 | `supplier_replies_apply.sql` | `delivery_case_replies` and `delivery_case_emails.message_id` |
| 6 | `stock_postings_apply.sql` | `stock_postings` — **only when stock posting is switched on** |

Every one has a matching `_rollback.sql` that drops exactly what it added.

To check what is already there:

```sql
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('invoices','invoice_line_items','delivery_cases','delivery_case_commitments',
                     'delivery_case_emails','delivery_case_replies','blocked_stock','tolerance_settings',
                     'stock_postings')
ORDER BY table_name;
```

---

## 3. Settings

All of these go in `backend/.env`, which is **never committed**. Nothing below is in the code.

Everything is **off by default**. The module runs with none of it set — you simply get no emails, no reply
reading and no stock posting.

### Reading bills (needed for scanning to work)

```dotenv
OCR_PARSE_URL=
OCR_PARSE_KEY=
OCR_SHOP_NAME="AURA Goa Store"
```

### Emailing suppliers about a delivery problem

```dotenv
OCR_MAIL_ENABLED=true
OCR_MAIL_FROM=theshop@gmail.com
OCR_MAIL_FROM_NAME="AURA Goa Store"
OCR_MAIL_REPLY_TO=theshop@gmail.com

# WHILE TESTING: sends every supplier email to this inbox instead of the supplier's own address,
# so a real supplier is never written to by accident. Delete the line for real use.
OCR_MAIL_REDIRECT_TO=theshop@gmail.com
OCR_MAIL_TEST_MARKER=true      # puts [TEST] on a diverted email. false to see it as a supplier would.

# Laravel's own mail settings. A Gmail APP PASSWORD, not the account password.
MAIL_MAILER=smtp
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=theshop@gmail.com
MAIL_PASSWORD=xxxxxxxxxxxxxxxx
MAIL_ENCRYPTION=tls
MAIL_FROM_ADDRESS=theshop@gmail.com
MAIL_FROM_NAME="AURA Goa Store"
```

### Reading supplier replies

```dotenv
OCR_IMAP_ENABLED=true
OCR_IMAP_USERNAME=theshop@gmail.com
OCR_IMAP_PASSWORD=xxxxxxxxxxxxxxxx    # the SAME app password as MAIL_PASSWORD
# host, port and encryption default to Gmail's, so they are only needed for another provider
```

**IMAP must be switched on in the mailbox**: Gmail → Settings → Forwarding and POP/IMAP → Enable IMAP.
Reading is off by default on a Google account and nothing will connect until it is on.

### Stock posting at goods receipt

```dotenv
STOCK_POST_ON_RECEIPT=true
OCR_STOCK_ON_PAYMENT=false
```

**Set both together.** With both true the service refuses to post anything, deliberately, rather than
double the stock. See `STOCK_POSTING_FOR_RHEA.md`.

After any `.env` change:

```bash
php artisan config:clear
```

and restart `php artisan serve`.

---

## 4. Check it works

```bash
cd backend
php artisan serve --port=8010
```

```bash
cd frontend
npm run dev
```

Open **Accounts → Invoices**. If the page loads and the KPI cards show numbers, the database side is fine.

Mailbox, without sending anything:

```bash
php artisan ocr:check-replies --show
```

That lists every message it can see and what it makes of each one. It writes nothing. If the credentials
are wrong you get a plain sentence saying which setting to look at, not a stack trace.

---

## 5. Things that go wrong, and what they mean

| What you see | What it is |
|---|---|
| `Class "Webklex\PHPIMAP\ClientManager" not found` | `composer install` not run |
| `relation "delivery_case_replies" does not exist` | migration 5 not run |
| "Email sending is switched off" | `OCR_MAIL_ENABLED` is not `true` |
| "The username or app password was refused" | wrong app password, or IMAP not enabled in Gmail |
| "Stock would be counted twice" | both stock switches are on; turn `OCR_STOCK_ON_PAYMENT` off |
| Page loads but every list is empty | backend not running on port 8010 |
| `'vite' is not recognized` | you are in `backend/`; `npm run dev` belongs in `frontend/` |

The frontend talks to `http://127.0.0.1:8010/api/ocr/...`. Nothing in the module reaches any other service
except the mail server and the bill-reading endpoint in `OCR_PARSE_URL`.

---

## 6. What this module does NOT touch

Worth knowing before reviewing the diff:

- **No file in `app/Modules/Procurement/` is changed.** Stock posting hooks onto the Eloquent `created`
  event that the `GoodsReceipt` model already fires. See `STOCK_POSTING_FOR_RHEA.md`.
- **No file in the Inventory module is changed.**
- `stock_ledger` is written only when `STOCK_POST_ON_RECEIPT` is on, as `RESTOCK` rows that continue the
  running `current_stock`. This needs the Inventory owner's agreement before being switched on in earnest.
- `composer.json` / `composer.lock` gain one package, and `frontend/package.json` gains one. Nothing else
  moved version.
- Three shared files are touched and nothing else outside the module: `backend/bootstrap/providers.php`
  (registers the module), `frontend/src/pages/Accounts.jsx` (mounts the screen),
  `frontend/package.json` (the OCR engine).