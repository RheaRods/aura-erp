# How to run the manager chatbot on your computer

The chatbot has three parts, and each runs in its own window:

1. **Agents** (Python): the part that talks to Gemini.
2. **Laravel** (PHP): the backend. It looks up the real data and sends the answer to the chat window.
3. **Frontend** (React): the website with the chat window on the Dashboard.

Nothing here changes the database. The chatbot only reads.

## What you need once

- PHP 8.3 and Composer, Node.js, and Python 3.12.
- A free Gemini key from Google AI Studio (https://aistudio.google.com). Every person uses their own key.
  Never paste a key into a file that is committed. The `.env` files below are ignored by git.

## One-time setup

**1. Agents.** In the `agents` folder, make a Python environment and install the packages:

    python -m venv %USERPROFILE%\aura-agents-venv
    %USERPROFILE%\aura-agents-venv\Scripts\python.exe -m pip install -r requirements.txt

Copy `agents/.env.example` to `agents/.env` and fill in:

- `AGENTS_API_TOKEN`: any long random text. Make one with
  `python -c "import secrets; print(secrets.token_urlsafe(32))"`
- `AGENTS_FAKE_LLM=false` (true gives canned answers and needs no key, only for demos)
- `LLM_MODEL=gemini-3.5-flash-lite` (one model name only)
- `GEMINI_API_KEY=` your own key

**2. Laravel.** In `backend/.env` (copy from `.env.example` if you don't have one) check these lines:

- `AGENTS_URL=http://127.0.0.1:8001`
- `AGENTS_API_TOKEN=` the **same** text as in `agents/.env`
- The chatbot needs no access code and no acting user any more: each person signs in with their own account
  (`POST /api/auth/login`), and their own role decides what they can ask. Managers and admins may use the chat.
  (`PROCUREMENT_ACTING_USER_ID`, `PROCUREMENT_ACTING_ROLE` and `PROCUREMENT_ACCESS_CODE` are still used by the Procurement and
  OCR pages, not by the chatbot.)
- To sign in on your own computer you need a user in the database with a password and the `personal_access_tokens` table. Ask
  the database owner for a login. Nothing here creates users or changes the database.

**3. Frontend.** In the `frontend` folder run `npm install`.

## Every time you want to use it

Open three windows.

**Agents**, in the `agents` folder:

    & "$env:USERPROFILE\aura-agents-venv\Scripts\python.exe" -m uvicorn main:app --port 8001

**Laravel**, in the `backend` folder:

    $env:Path = "C:\php83;" + $env:Path
    php artisan serve --port 8010

**Frontend**, in the `frontend` folder:

    $env:VITE_API_URL = "http://127.0.0.1:8010"
    npm run dev

Open the address Vite prints (it ends in `/aura-erp/`) and sign in. Check that everything is connected:

    Invoke-RestMethod http://127.0.0.1:8010/api/procurement/health

You want `db` and `agents` both showing `ok=True`.

## Try it

Open the chat window on the Dashboard and ask:

- "Who are my suppliers?" (an answer and an **Open Suppliers** button)
- "How many purchase orders are in each status?"
- "Which suppliers deliver on time?" and then "Which of them are the slowest?"
- "Take me to sales." (a button to the Sales page)
- "Which items are low on stock?" and "What is the stock of rice?"

## What it can and cannot do

- It can read suppliers, purchase orders and stock levels, and give buttons that open a page.
- It cannot change anything. It does not read sales or invoices yet: for those it only opens the page.
- A button opens the page. It does not yet pick a tab inside Procurement.

## If something goes wrong

| What you see | What it usually means |
|---|---|
| "The assistant is busy right now" | Gemini is busy (free plan), or the agents window is not running. Wait a minute and ask again. |
| "That is taking too long" | The answer took over 80 seconds. Ask again. |
| `db ... Database unreachable` in the health check | The shared database is slow or asleep. Wait a few minutes. Check your internet. |
| 403 / `role_not_allowed` | Your account's role is not allowed. Only managers and admins may use the chat. |
| 401 | You are not signed in, or the sign-in ran out. Sign in again. |
| Too many questions | The limit is 20 a minute for everyone. Wait a minute. |
| Nothing happens in the chat | Is `VITE_API_URL` set in the **same** window as `npm run dev`? Restart it there. |

## Checks before you push

    cd backend  ->  php artisan test tests/Feature/Chatbot
    cd agents   ->  python -m pytest -q
    cd frontend ->  npm run build

More detail: `backend/app/Modules/Chatbot/README.md` and `agents/chatbot/README.md`.
