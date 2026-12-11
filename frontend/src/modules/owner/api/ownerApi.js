// Calls to the Laravel Owner API (backend/app/Modules/Owner). Read-only: every call here is a GET.
// Each function returns a "fetcher" that useApi understands. Called with { peek: true } it answers at once with the last
// answer it got (or nothing if it never loaded), so a page you come back to shows its numbers straight away while the
// fresh answer loads quietly. Called to load, it asks the server.
import api from '@/lib/api';
import { accessHeaders, lock } from '@/modules/procurement/api/accessCode';

// Until the Owner routes use the signed-in user's token alone (see README), an online backend also wants the shared access code.

// The server answers one request at a time and each takes a few seconds, so identical requests are shared:
// the same URL asked again within CACHE_MS reuses the first request (also while it is still loading).
// A failed request is never kept, so the next try asks the server again.
const CACHE_MS = 60_000;
const inFlight = new Map(); // url -> { at, promise }
const lastAnswer = new Map(); // url -> the last good answer, however old

const get = (path, query) => (o = {}) => {
  const key = `${path}?${new URLSearchParams(Object.entries(query || {}).filter(([, v]) => v != null && v !== '')).toString()}`;
  if (o.peek) return lastAnswer.get(key);
  const hit = inFlight.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = api.get(`/api/owner/${path}`, { query, headers: accessHeaders() }); // no abort signal: other callers may be sharing this request
  promise.catch((err) => { if (err.status === 401) lock(); });
  inFlight.set(key, { at: Date.now(), promise });
  promise.then((data) => lastAnswer.set(key, data), () => { if (inFlight.get(key)?.promise === promise) inFlight.delete(key); });
  return promise;
};

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The last `n` days including today, as the YYYY-MM-DD dates the API expects (both ends included). */
export function lastDays(n) {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (n - 1));
  return { from: iso(from), to: iso(to) };
}

export const ownerApi = {
  salesSummary: (range) => get('sales/summary', range),
  salesTrend: (range, interval) => get('sales/trend', { ...range, interval }),
  topProducts: (range, limit = 10, orderBy = 'revenue') => get('sales/top-products', { ...range, limit, order_by: orderBy }),
  byCategory: (range) => get('sales/by-category', range),
  inventory: (query) => get('inventory', query),
  inventoryHealth: () => get('inventory/health'),
  activity: (query) => get('activity', query),
};

export default ownerApi;
