# Vendor discovery module (Akancha): part 1 of 2 (backend, agent, SQL)

Web vendor search with manager approval. The React review screen is in the part 2 zip. **Start with `START_HERE.md` in the part 2 zip.**

## How it works
1. Rhea's flow needs more vendors (new item with no match, or the approved vendors all declined).
2. `POST /api/vendor-discovery/requests/{id}/search` (Laravel) sends the product and an **exclusion list**
   (declined / timed-out suppliers + vendors a manager already rejected) to the Python agent.
3. The agent searches the web (Tavily, basic depth), keeps only facts the page states (price, delivery,
   rating, certifications, each with its source URL), drops excluded vendors and returns candidates.
4. Laravel drops vendors that are already suppliers and **queues the rest in `vendor_discovery_candidates`** as `pending_review`. Nothing is a supplier yet.
5. A **manager/admin** approves or rejects each one.
   - Approve: copied into `suppliers` (`source = discovered`) and `supplier_products`, in one transaction. Rhea's ranking then sees it.
   - Reject: excluded from later searches for that request.
6. If nothing eligible comes back: status `none_eligible`, message "No eligible vendors found. Revise the search or add a vendor manually."

## Files (copy into your clone, same paths)
```
agents/vendor_discovery/*            new
agents/tests/test_vendor_discovery.py new (pytest)
backend/app/Modules/VendorDiscovery/ new
backend/tests/Unit/VendorDiscovery/  new
docs/migrations/VD1_*                new (SQL for the DB owner)

None of these overwrite an existing file.
```

## Shared-file edits (tell the team: 1-2 lines each)
Updated for Rhea's 2026-12-03 changes (shared token on the whole app, `core/` package).
1. `agents/main.py`, add two lines (next to the procurement router):
   ```python
   from vendor_discovery.router import router as vendor_discovery_router
   app.include_router(vendor_discovery_router)
   ```
   The shared-token check already covers it (`Depends(require_token)` on the app), so my router has none of its own.
2. `agents/requirements.txt`: `httpx==0.28.1` is already listed, but under "tests". My code uses it at runtime, so move it above that line.
3. `agents/.env` and `agents/.env.example`, add:
   ```
   TAVILY_API_KEY=
   # sample = built-in fake vendors, no credits used. Keep it while building the UI.
   VENDOR_SEARCH_MODE=sample
   ```
   (`AGENTS_API_TOKEN` is already set up the same way for the other agents.)
4. `backend/bootstrap/providers.php`, add `App\Modules\VendorDiscovery\VendorDiscoveryServiceProvider::class,`

## Database (do NOT run migrate)
Give `docs/migrations/VD1_apply.sql` and `VD1_REVIEW.md` to the DB owner. One new table, nothing else changes.

## Run the agent tests
```
cd agents
.venv\Scripts\activate
python -m pytest -q tests/test_vendor_discovery.py     # 16 tests
```

## Status
- Agent: 16 tests pass, run against Rhea's real `core/security.py` on FastAPI 0.165.0 (the version she pins). I did not run them inside the full agents app, because that needs CrewAI.
- Laravel: all files pass `php -l`; the matching rules were checked against the Python ones. **The Laravel module has not been run against a database or with PHPUnit** (the package install failed in my environment). Run it once on your laptop after the SQL is applied.
- Sample mode returns clearly labelled fake vendors (`.invalid` domains). The database refuses to approve them.

## Security
The routes sit behind the same shared access code as `/api/procurement` (`RequireAccessCode`), and only a manager or admin
(`ApprovalRules::APPROVER_ROLES`) can approve or reject a vendor. Rhea's access-code middleware only wraps her own routes,
so without this my routes would have been open.

## Where part 2 (React) plugs in
Rhea's screens already point at this module: `RequestDrawer.jsx` shows "needs_rediscovery" and `VendorRankingTab.jsx` shows
"needs discovery: find distributors in the Vendor Discovery module". Part 2 will be a `DiscoveryPanel` component in
`frontend/src/modules/vendor-discovery/` that Rhea mounts in those two places (a line or two each).
