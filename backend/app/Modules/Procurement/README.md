# backend/app/Modules/Procurement

The Procurement module: routes, validation, business logic, all calculations, DB access, scheduler, mail and events. React calls it under **`/api/procurement`**; it calls `/agents` only for LLM reasoning.

| Folder / file | What goes here |
|---|---|
| `routes.php` | Module routes, loaded under `/api/procurement` (`api` middleware) by `ProcurementServiceProvider` |
| `ProcurementServiceProvider.php` | Registers the routes and module migrations (listed in `bootstrap/providers.php`) |
| `Controllers/` | Thin HTTP controllers that call Services |
| `Models/` | Eloquent models using the **exact live table and column names** (`docs/schema/*.csv`) |
| `Services/` | Business logic and calculations: scoring, confidence, thresholds, timeouts, dispatch fallback |
| `Services/Agents/` | Calls the AI agents, checks their answers again, saves the analysis. Any failure = `AgentsUnavailable` (503) = manual mode |
| `Requests/` | FormRequest validation, shared by the AI and manual paths |
| `Jobs/` | Scheduled and queued work: reorder scan, reply timeouts, reminders |
| `Mail/` | PO emails (sent via the Gmail API) |
| `Policies/` | Authorization: role checks against `user_profiles.role` and `approval_thresholds` |
| `Database/migrations/` | **Proposals only.** The DB is a teammate's shared Supabase. Never run `migrate`, `migrate:fresh` or seeders against it. |
