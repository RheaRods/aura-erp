import api from '@/lib/api';

// Every call the Trend Analyzer makes. React talks only to Laravel; Laravel
// talks to the Python agents service. Nothing here reaches a database directly.
const base = '/api/trends';

export const trendsApi = {
  // The engine, one step at a time, so the page can show it working.
  runStart: (region = 'Goa') => api.post(`${base}/run/start`, { region }),
  runExtract: (runId) => api.post(`${base}/run/${runId}/extract`),
  runAnalyze: (runId) => api.post(`${base}/run/${runId}/analyze`),

  // What the last run produced.
  runs: () => api.get(`${base}/runs`),
  run: (id) => api.get(`${base}/runs/${id}`),

  // A person decides on every card. Nothing is ordered either way.
  approve: (id, body) => api.post(`${base}/recommendations/${id}/approve`, body),
  reject: (id, body) => api.post(`${base}/recommendations/${id}/reject`, body),
  ignore: (id, body) => api.post(`${base}/recommendations/${id}/ignore`, body),
  edit: (id, body) => api.patch(`${base}/recommendations/${id}`, body),

  ideaApprove: (id, body) => api.post(`${base}/ideas/${id}/approve`, body),
  ideaReject: (id, body) => api.post(`${base}/ideas/${id}/reject`, body),
  ideaIgnore: (id, body) => api.post(`${base}/ideas/${id}/ignore`, body),
  ideaEdit: (id, body) => api.patch(`${base}/ideas/${id}`, body),

  // Never suggest this again. Ignoring adds to it; the engine drops it from then on.
  blocked: () => api.get(`${base}/blocked`),
  block: (name, reason, by, kind = 'product') => api.post(`${base}/blocked`, { name, reason, by, kind }),
  unblock: (name, kind) => api.delete(`${base}/blocked`, { query: kind ? { name, kind } : { name } }),

  // Events the engine reads before it searches.
  events: () => api.get(`${base}/events`),
  addEvent: (body) => api.post(`${base}/events`, body),
  updateEvent: (name, on, body) => api.put(`${base}/events?name=${encodeURIComponent(name)}&on=${on}`, body),
  deleteEvent: (name, on) => api.delete(`${base}/events?name=${encodeURIComponent(name)}&on=${on}`),
};

export default trendsApi;
