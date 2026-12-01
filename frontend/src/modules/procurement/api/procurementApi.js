// Procurement calls to Laravel, built on lib/api.js. Every function maps to
// a route under /api/procurement in backend/app/Modules/Procurement/routes.php.
// The backend routes are added phase by phase (see PHASE_PLAN.md); until a
// route exists its call fails with a 404 ApiError, which the UI shows as-is.
import api from '@/lib/api';

const BASE = '/api/procurement';

export const procurementApi = {
  // Status: DB reachable + agents (AI) available
  health: opts => api.get(`${BASE}/health`, opts),

  // Requests (Phase 2)
  listRequests: query => api.get(`${BASE}/requests`, { query }),
  getRequest: id => api.get(`${BASE}/requests/${id}`),
  createRequest: data => api.post(`${BASE}/requests`, data),
  decideRequest: (id, data) => api.post(`${BASE}/requests/${id}/decision`, data),

  // Vendor ranking (Phase 3)
  getRanking: requestId => api.get(`${BASE}/requests/${requestId}/ranking`),
  runRanking: requestId => api.post(`${BASE}/requests/${requestId}/ranking`),
  saveShortlist: (requestId, data) => api.put(`${BASE}/requests/${requestId}/shortlist`, data),
  decideShortlist: (requestId, data) => api.post(`${BASE}/requests/${requestId}/shortlist/decision`, data),

  // Purchase orders (Phase 4)
  listPurchaseOrders: query => api.get(`${BASE}/purchase-orders`, { query }),
  getPurchaseOrder: id => api.get(`${BASE}/purchase-orders/${id}`),
  createPurchaseOrder: data => api.post(`${BASE}/purchase-orders`, data),
  updatePurchaseOrder: (id, data) => api.patch(`${BASE}/purchase-orders/${id}`, data),
  sendPurchaseOrder: (id, data) => api.post(`${BASE}/purchase-orders/${id}/send`, data),
  recordVendorResponse: (id, data) => api.post(`${BASE}/purchase-orders/${id}/vendor-response`, data),

  // Deliveries & receipts (Phase 5)
  updateDeliveryStatus: (poId, data) => api.post(`${BASE}/purchase-orders/${poId}/delivery-status`, data),
  listReceipts: query => api.get(`${BASE}/receipts`, { query }),
  createReceipt: data => api.post(`${BASE}/receipts`, data),

  // Suppliers & products (read-only lookups; Phase 1)
  // query: { page, per_page (max 100), search }
  listSuppliers: (query, opts) => api.get(`${BASE}/suppliers`, { ...opts, query }),
  listProducts: query => api.get(`${BASE}/products`, { query }),

  // Approvals & audit (Phase 6)
  listApprovals: query => api.get(`${BASE}/approvals`, { query }),
  listAudit: query => api.get(`${BASE}/audit`, { query }),
};

export default procurementApi;
