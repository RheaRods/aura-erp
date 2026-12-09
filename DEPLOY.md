# Putting AURA ERP online (Vercel, free plan)

One Vercel project runs all parts on one address, next to the database (Tokyo). `vercel.json` holds the setup.

| Address | Part |
|---|---|
| `/api/…` and `/supplier-reply/…` | Laravel, built from `backend/Dockerfile` |
| everything else | React, built from `frontend/` |
| no address: only Laravel can reach it | the AI service, built from `agents/Dockerfile` |

## First time

1. **Ask the database owner.** The shared database password will be saved in Vercel.
2. In Vercel: the project → **Settings → Environment Variables**. Add the variables below for **Production** only.
3. Merge to `main`. Vercel publishes `main`; other branches only get a test build.

| Variable | Value |
|---|---|
| `APP_KEY` | a new one: `php artisan key:generate --show` |
| `DB_CONNECTION`, `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SSLMODE` | as in `backend/.env` |
| `DB_PORT` | **`6543`**, not 5432: online there can be many connections, and this port shares them |
| `PROCUREMENT_ACCESS_CODE` | a random code of 12 or more characters |
| `PROCUREMENT_ACTING_USER_ID`, `PROCUREMENT_ACTING_ROLE`, `PROCUREMENT_ALLOW_SELF_APPROVAL`, `PROCUREMENT_PO_STATUS_CHECK` | as in `backend/.env` |
| `MAIL_…`, `PROCUREMENT_MAIL_REDIRECT_TO` | as in `backend/.env` |
| `AGENTS_API_TOKEN` | a random password between Laravel and the AI service (how to make one: `agents/.env.example`) |
| `GEMINI_API_KEY` | the Gemini key, as in `agents/.env` |
| `OCR_PARSE_URL`, `OCR_PARSE_KEY` | Accounts / Invoices bill reader, as in `backend/.env` (Britnie has them) |
| `OCR_MAIL_ENABLED`, `OCR_MAIL_REDIRECT_TO` | Accounts emails to suppliers: `true`, and ALWAYS the test inbox (same as `PROCUREMENT_MAIL_REDIRECT_TO`) so no real supplier is emailed |

Don't add `AGENTS_URL`: Vercel fills it in (`bindings` in `vercel.json`).

After changing a variable, redeploy: variables only reach new deployments.

## Good to know

- **Access code:** there is no login yet, so everyone with the code acts as the one configured user. Without a code the online backend stays closed. Suppliers don't need it: their links are signed. To lock everyone out, change the code and redeploy.
- **Emails:** Confirm / Decline links use the production address by themselves. Keep `PROCUREMENT_MAIL_REDIRECT_TO` set, so no real supplier gets a test email.
- **Reminders and automatic timeouts don't run online.** The free plan only runs timed jobs once a day. Keep `PROCUREMENT_AUTOMATION` off.
- **AI:** the model is set in `agents/Dockerfile`. Without `AGENTS_API_TOKEN` and `GEMINI_API_KEY`, or when Gemini is down, everything works by hand. The first AI answer after a few quiet minutes can take up to a minute.
- **First visit** after a few quiet minutes is slower, because the backend has to start.
- **Never run migrations from there.** The safety lock stays on.
