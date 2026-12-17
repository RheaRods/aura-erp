import api from '@/lib/api';
import sampleOrders from './sampleOrders';

// Staff side of customer orders. Routes: docs/b2c/API.md ("Staff Orders page").
// Laravel answers; this module never talks to the database.
//
// SAMPLE DATA: set VITE_B2C_SAMPLE_ORDERS=true in frontend/.env (never in a
// deployed build) to see the tab before the CustomerOrders backend exists.
// The tab then says so on screen. Remove this switch once PR 2 is merged.
export const USING_SAMPLE = import.meta.env.VITE_B2C_SAMPLE_ORDERS === 'true';

const real = {
  /** { data: [order], counts: { status: n }, summary: { approved_today, rejected_today, value_on_hold } } */
  list: ({ status, search } = {}, opts = {}) => api.get('/api/orders', { query: { status, search, per_page: 100 }, signal: opts.signal }),
  /** { order } with items (available_now), customer and history */
  get: (id, opts = {}) => api.get(`/api/orders/${id}`, { signal: opts.signal }).then((r) => r.order ?? r),
  approve: (id) => api.post(`/api/orders/${id}/approve`).then((r) => r.order ?? r),
  reject: (id, reason) => api.post(`/api/orders/${id}/reject`, { reason }).then((r) => r.order ?? r),
};

const customerOrdersApi = USING_SAMPLE ? sampleOrders : real;
export default customerOrdersApi;

/** The backend is there but the B2C1 tables aren't (503 orders_not_set_up). */
export const notSetUp = (err) => err?.status === 503 && err?.data?.error === 'orders_not_set_up';
