# AURA Owner Console (frontend)

React + Vite + Tailwind. Owner console with a Finance / Stock & suppliers assistant, plus `ManagerChat` and `CustomerChat` components.

    npm install
    copy .env.example .env      (Mac/Linux: cp .env.example .env)
    npm run dev                 -> http://localhost:5173

The console is **live by default**: pages read the Laravel API (`VITE_API_URL`) and show an honest "not connected" state for anything the API cannot supply yet. Set `VITE_OWNER_DEMO=true` for the labelled sample-data mode (`src/admin/data.js`). See `../OWNER_CONSOLE_AUDIT.md` and `../OWNER_API_CONTRACT.md`. The chat talks to the backend in ../backend.
To combine with the team's ERP later, copy `src/admin` and `src/chatbot` into their app (see ../INTEGRATION_CONTEXT.md).

## Login
The console is login-ready (role, user, getToken and onSignOut props). Templates: `auth-template/`. Guide: `../LOGIN_INTEGRATION.md`.
Dev-only role preview: `http://localhost:5173/?role=manager`.
