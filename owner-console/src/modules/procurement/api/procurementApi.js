// Procurement calls to Laravel, built on lib/api.js (via cachedApi.js). Every function maps to
// a route in backend/app/Modules/Procurement/routes.php (/api/procurement).
// Each takes an optional last `opts` ({ signal }) for cancellation.
import api from './cachedApi';

const BASE = '/api/procurement';

export const procurementApi = {
  // Status: DB reachable + agents (AI) available
  health: opts => api.get(`${BASE}/health`, opts),

  // Lookups (read-only)
  listProducts: (query, opts) => api.get(`${BASE}/products`, { ...opts, query }),
  listSuppliers: (query, opts) => api.get(`${BASE}/suppliers`, { ...opts, query }), // { page, per_page, search, group: own | discovered | ordered }
  createSupplier: data => api.post(`${BASE}/suppliers`, data), // { name, phone, email, city, address }
  updateSupplier: (id, data) => api.patch(`${BASE}/suppliers/${id}`, data), // same fields
  deleteSupplier: id => api.delete(`${BASE}/suppliers/${id}`), // only if never used
  getSupplier: (id, opts) => api.get(`${BASE}/suppliers/${id}`, opts),

  // Requests
  listRequests: (query, opts) => api.get(`${BASE}/requests`, { ...opts, query }), // { status, search }
  getRequest: (id, opts) => api.get(`${BASE}/requests/${id}`, opts),
  getTimeline: (id, opts) => api.get(`${BASE}/requests/${id}/timeline`, opts),
  createRequest: data => api.post(`${BASE}/requests`, data),

  // New item received: pre-filled item master confirm (inserts, or links an existing product)
  getItemMasterPreview: (requestId, opts) => api.get(`${BASE}/requests/${requestId}/item-master`, opts),
  addToItemMaster: requestId => api.post(`${BASE}/requests/${requestId}/item-master`, {}),

  // Forecast rows (Tanvi's module) not yet turned into requests
  listForecastItems: opts => api.get(`${BASE}/forecast-items`, opts),

  // Vendor ranking (manual top 3)
  getCandidates: (requestId, opts) => api.get(`${BASE}/requests/${requestId}/candidates`, opts),
  saveShortlist: (requestId, data) => api.put(`${BASE}/requests/${requestId}/shortlist`, data), // { items: [{supplier_id, rank, notes, unit_price}], from_ai }
  approveShortlist: (requestId, data) => api.post(`${BASE}/requests/${requestId}/shortlist/approve`, data), // { comment }
  rejectShortlist: (requestId, data) => api.post(`${BASE}/requests/${requestId}/shortlist/reject`, data), // { comment }

  // Ask suppliers for their price before ordering
  getPrices: (requestId, opts) => api.get(`${BASE}/requests/${requestId}/prices`, opts),
  askPrices: (requestId, data) => api.post(`${BASE}/requests/${requestId}/prices`, data), // { supplier_ids, reply_by, note }: emails each one a link

  // Purchase orders
  listPurchaseOrders: (query, opts) => api.get(`${BASE}/purchase-orders`, { ...opts, query }), // { status, stage }
  getPurchaseOrder: (id, opts) => api.get(`${BASE}/purchase-orders/${id}`, opts),
  updatePurchaseOrder: (id, data) => api.patch(`${BASE}/purchase-orders/${id}`, data), // { expected_delivery, lines: [{id, quantity, unit_price}] }
  approvePurchaseOrder: (id, data) => api.post(`${BASE}/purchase-orders/${id}/approve`, data),
  rejectPurchaseOrder: (id, data) => api.post(`${BASE}/purchase-orders/${id}/reject`, data), // { comment }
  markSent: (id, data) => api.post(`${BASE}/purchase-orders/${id}/send`, data), // { email: { subject, body } | null }
  emailPurchaseOrder: (id, data) => api.post(`${BASE}/purchase-orders/${id}/email`, data), // { subject, body }: really sends it
  recordResponse: (id, data) => api.post(`${BASE}/purchase-orders/${id}/responses`, data),
  askSupplier: id => api.post(`${BASE}/purchase-orders/${id}/ask-supplier`, {}), // emails them to press Confirm or Decline
  reopen: (id, data) => api.post(`${BASE}/purchase-orders/${id}/reopen`, data), // { comment }: a typed-in yes was wrong
  cancelRest: (id, data) => api.post(`${BASE}/purchase-orders/${id}/cancel-rest`, data), // { comment }: the rest, or all of it, isn't coming
  markTimedOut: id => api.post(`${BASE}/purchase-orders/${id}/timeout`, {}),
  decideResponse: (responseId, data) => api.post(`${BASE}/responses/${responseId}/decision`, data), // { decision: accept|reject, comment }

  // AI help (503 = AI unavailable, carry on by hand). Never decides or sends anything.
  runAiAnalysis: (requestId, data) => api.post(`${BASE}/requests/${requestId}/ai-analysis`, data), // { force }
  draftEmail: id => api.post(`${BASE}/purchase-orders/${id}/ai-email-draft`, {}),
  classifyReply: (id, data) => api.post(`${BASE}/purchase-orders/${id}/ai-classify-reply`, data), // { text }

  // Deliveries & receipts
  updateDeliveryStatus: (id, data) => api.post(`${BASE}/purchase-orders/${id}/delivery-status`, data), // { status }
  recordReceipt: (id, data) => api.post(`${BASE}/purchase-orders/${id}/receipts`, data),

  // Approvals & audit
  listApprovals: opts => api.get(`${BASE}/approvals`, opts),
  listAudit: (query, opts) => api.get(`${BASE}/audit`, { ...opts, query }), // { entity_type, entity_id, page }
};

export default procurementApi;
