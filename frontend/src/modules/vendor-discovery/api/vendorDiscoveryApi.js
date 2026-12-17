// Vendor discovery calls to Laravel, built on lib/api.js. Every function maps to a route in
// backend/app/Modules/VendorDiscovery/routes.php (/api/vendor-discovery).
// Calls carry the shared access code, exactly like the procurement calls do.
import api from '@/lib/api';
import { accessHeaders, lock } from '@/modules/procurement/api/accessCode';

const BASE = '/api/vendor-discovery';

const withCode = request =>
  request({ headers: accessHeaders() }).catch(err => {
    if (err.status === 401) lock(); // the code is missing or wrong: Procurement asks for it again
    throw err;
  });

export const vendorDiscoveryApi = {
  // All candidates found for a request (pending, approved and rejected), oldest search first
  listCandidates: (requestId, opts) => withCode(h => api.get(`${BASE}/requests/${requestId}/candidates`, { ...opts, ...h })),
  // Run the web search. Results are only QUEUED for review; nothing becomes a supplier.
  // { wider: true } also searches all of India ("Search wider"); the default is near the shop first.
  search: (requestId, data = {}) => withCode(h => api.post(`${BASE}/requests/${requestId}/search`, data, h)),
  // Manager / admin only (the server checks the role)
  approve: (candidateId, data) => withCode(h => api.post(`${BASE}/candidates/${candidateId}/approve`, data, h)), // { comment }
  reject: (candidateId, data) => withCode(h => api.post(`${BASE}/candidates/${candidateId}/reject`, data, h)), // { comment } required
};
