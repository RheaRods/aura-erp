import api from '@/lib/api';

// Every call Demand Forecast makes. React talks only to Laravel; Laravel reads
// the tables and talks to the Python engine. Nothing here touches a database.
const base = '/api/forecast';

// The last payload is kept in memory and in this tab's session storage, so opening the page
// shows the last result at once and refreshes quietly behind it.
const KEY = 'aura.forecast.latest';
let last = null;
const remember = (d) => {
  last = d;
  try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage full or blocked: memory still works */ }
  return d;
};
const recall = () => {
  if (last) return last;
  try {
    const raw = sessionStorage.getItem(KEY);
    last = raw ? JSON.parse(raw) : null;
  } catch { last = null; }
  return last;
};

export const forecastApi = {
  // What was last seen on this device, or null. Shown first, then replaced by latest().
  cached: () => { const d = recall(); return d && d.status === 'ok' ? d : null; },

  // The last result. { status: 'none' } until a forecast has been run.
  latest: () => api.get(`${base}/latest`).then(remember),

  // Warm the cache before the page is opened. Never throws.
  prefetch: () => api.get(`${base}/latest`).then(remember).catch(() => null),

  // Keep the remembered decisions in step with what was just saved.
  rememberDecision: (productId, decision) => {
    const d = recall();
    if (d) remember({ ...d, decisions: { ...(d.decisions || {}), [productId]: decision } });
  },

  // Work everything out again from the shop's own sales (a few seconds).
  run: (leadDays) => api.post(`${base}/run`, leadDays ? { lead_days: leadDays } : {}).then(remember),

  // What a person decides on a reorder card: approve it, change its quantity, or remove it.
  // Approving records the decision only. Procurement then lists it under "From forecasting".
  decide: (body) => api.post(`${base}/approvals`, body),
  approvals: (status) => api.get(`${base}/approvals`, status ? { query: { status } } : undefined),
};

export default forecastApi;
