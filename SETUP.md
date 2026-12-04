# Setup

Three services: React (`frontend/`) → Laravel (`backend/`) → FastAPI agents (`agents/`). React only talks to Laravel. The agents are optional: without them, procurement works in manual mode.

The database is the team's shared Supabase. **Never run `migrate`, `migrate:fresh` or seeders against it.**

## Backend (Laravel, PHP 8.3)

```powershell
cd backend
composer install
copy .env.example .env      # then fill in DB_*, APP_KEY and PROCUREMENT_ACTING_*
php artisan key:generate
php artisan serve --port=8010
```

- On WAMP, use WAMP's PHP 8.3 (e.g. `C:\wamp64\bin\php\php8.3.0\php.exe`) for every `php` and `composer` command.
- Use any free port, and put the same one in `VITE_API_URL`. On some machines 8000 is taken (e.g. by Splunk).
- `php artisan serve` on Windows handles **one request at a time**. While the AI is working (up to a minute), other pages wait.
- It keeps its database connection open between requests, which saves about a second each time. Set `DB_PERSISTENT=false` in `.env` to turn that off.
- A little faster still: run `$env:XDEBUG_MODE='off'` in the same terminal before `php artisan serve`.

Tests: `php vendor/bin/phpunit` (no database, no AI).

## Frontend (React, Vite)

```powershell
cd frontend
npm install
copy .env.example .env      # VITE_API_URL=http://127.0.0.1:8010
npm run dev
```

## Agents (Python 3.10–3.13, FastAPI + CrewAI)

```powershell
cd agents
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt      # large: can take 10 minutes or more the first time
copy .env.example .env
uvicorn main:app --port 8001
```

### Keys in `agents/.env`

| Key | Value |
|---|---|
| `AGENTS_API_TOKEN` | Shared secret. **The same value must be in `backend/.env`.** Without it the agents refuse every call and procurement stays in manual mode. Make one with `python -c "import secrets; print(secrets.token_urlsafe(32))"` |
| `AGENTS_FAKE_LLM` | `true` = canned demo answers: no key needed, nothing sent to an AI provider. The UI labels them "Demo AI". `false` = the real model |
| `LLM_PROVIDER` | `gemini`, `openai`, `anthropic` or `ollama` |
| `LLM_MODEL` | The model name as the provider writes it, without a prefix |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Only the one for your provider. Ollama needs none (`OLLAMA_BASE_URL`, default `http://localhost:11434`) |
| `LLM_TIMEOUT_SECONDS` | Default 25. Keep it below Laravel's 30 |

### Keys in `backend/.env`

```
AGENTS_URL=http://127.0.0.1:8001
AGENTS_API_TOKEN=<the same value as in agents/.env>
PROCUREMENT_EMAIL_STORE_NAME="Varca Mart"
PROCUREMENT_EMAIL_STORE_ADDRESS="<the store's full delivery address>"
```

Restart both services after changing a `.env` file. `.env` files are git-ignored; never commit one.

### Check that it works

- The chip at the top of Procurement says "AI available", "AI demo mode" or "AI unavailable – manual mode".
- Tests (always fake, never call a model): `python -m pytest`
- One real call per agent, with made-up seed data and your key: `python smoke_real.py`

### What is sent to the AI provider (only with `AGENTS_FAKE_LLM=false`)

- Product, quantity, priority and needed-by date.
- Supplier names, towns, prices, scores, delivery history and staff review comments.
- PO details, and supplier replies someone pastes in.

Supplier phone numbers and email addresses, staff names and database credentials are not sent, unless someone typed them into a comment or a pasted reply.

## Emailing suppliers

Off until you set it up. In `backend/.env`:

```
MAIL_MAILER=smtp                 # log = write emails to storage/logs instead of sending
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=<the store's Gmail address>
MAIL_PASSWORD="<a Google app password>"
MAIL_FROM_ADDRESS=<the same address>
PROCUREMENT_MAIL_REDIRECT_TO=<your own address>   # every email goes here, never to a supplier
PROCUREMENT_LINK_BASE_URL=http://127.0.0.1:8010   # where the Confirm / Decline links point
```

- **Real suppliers:** only if `PROCUREMENT_MAIL_REDIRECT_TO` is empty and `PROCUREMENT_MAIL_TO_SUPPLIERS=true`. The links must then point to a public address.
- **Reminders and timeouts:** set `PROCUREMENT_AUTOMATION=true` and keep `php artisan schedule:work` running. Do this on **one** computer only, because everyone shares the database. `php artisan procurement:check-replies --dry-run` shows what is due without doing it.
