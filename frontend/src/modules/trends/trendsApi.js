// Everything the Trend Analyzer page asks of the backend. Laravel only; never the database or Python directly.
import { api } from '../../lib/api';

const base = '/api/trends';

export const trendsApi = {
  async latestRun() {
    const runs = await api.get(`${base}/runs`);
    return Array.isArray(runs) && runs.length ? runs[0] : null;
  },
  getRun: (id) => api.get(`${base}/runs/${id}`),
  runAgent: (region = 'Goa') => api.post(`${base}/run`, { region }),
  approve: (id, body) => api.post(`${base}/recommendations/${id}/approve`, body),
  reject: (id, body) => api.post(`${base}/recommendations/${id}/reject`, body),
  ignore: (id, body) => api.post(`${base}/recommendations/${id}/ignore`, body),
  edit: (id, body) => api.patch(`${base}/recommendations/${id}`, body),
  // Hand-off to Procurement (approved items -> draft order -> export)
  handoff: () => api.get(`${base}/handoff`),
  addToDraft: (items, decided_by) => api.post(`${base}/draft/items`, { items, decided_by }),
  setDraftQty: (source, id, quantity) => api.patch(`${base}/draft/items`, { source, id, quantity }),
  removeFromDraft: (source, id) => api.post(`${base}/draft/items/remove`, { source, id }),
  discardDraft: () => api.delete(`${base}/draft`),
  exportDraft: (format) => api.get(`${base}/draft/export`, { query: { format } }),
  // Events calendar
  events: () => api.get(`${base}/events`),
  addEvent: (body) => api.post(`${base}/events`, body),
  updateEvent: (name, on, body) => api.put(`${base}/events?name=${encodeURIComponent(name)}&on=${on}`, body),
  deleteEvent: (name, on) => api.delete(`${base}/events?name=${encodeURIComponent(name)}&on=${on}`),
  // New-product ideas (inventory_opportunities)
  ideaApprove: (id, body) => api.post(`${base}/ideas/${id}/approve`, body),
  ideaReject: (id, body) => api.post(`${base}/ideas/${id}/reject`, body),
  ideaIgnore: (id, body) => api.post(`${base}/ideas/${id}/ignore`, body),
  ideaEdit: (id, body) => api.patch(`${base}/ideas/${id}`, body),
};