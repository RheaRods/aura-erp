// ============================================================================
//  ACTION ROUTES: the ONE frontend file teammates edit to link their screen to the chatbot.
//
//  The backend sends buttons like { id: "review_purchase_orders", label: "...", params: { po_number: "PO-2041" } }.
//  Here, each action id is mapped to a destination. The chatbot only OPENS the screen; the human does the work there.
//
//  Two kinds of destination:
//    { type: 'tab', tab: 'procurement', params: { po: 'PO-2041' } }   -> a tab inside the owner console (AdminApp)
//    { type: 'url', href: '<path>' }                                    -> another screen/app (same site only)
//
//  See INTEGRATION_CONTEXT.md for the full guide.
// ============================================================================

// Build a link to a screen of the ERP app (aura-erp). Works on localhost and GitHub Pages (uses Vite's base path).
export const erpUrl = (query = {}) => `${import.meta.env.BASE_URL}?${new URLSearchParams(query).toString()}`;

export const ACTION_ROUTES = {
  // ---- owner / admin console ----
  // Teammate: replace the target below with YOUR approval screen when it exists.
  review_purchase_orders: () => ({ type: 'tab', tab: 'procurement', params: { tab: 'orders' } }),
  review_overdue_invoices: () => ({ type: 'tab', tab: 'finance', params: { tab: 'Invoices' } }),
  open_finance: () => ({ type: 'tab', tab: 'finance' }),
  open_procurement: () => ({ type: 'tab', tab: 'procurement' }),

  // ---- manager dashboard: stock, restock, suppliers (PLACEHOLDERS: each screen's owner sets the real route) ----
  // These open the matching tab of the Procurement module that is inside this console. (The buttons are navigation only.)
  review_low_stock: () => ({ type: 'tab', tab: 'products' }),
  start_restock_request: () => ({ type: 'tab', tab: 'procurement', params: { tab: 'requests' } }),
  review_restock_requests: () => ({ type: 'tab', tab: 'procurement', params: { tab: 'requests' } }),
  search_suppliers: () => ({ type: 'tab', tab: 'procurement', params: { tab: 'suppliers' } }),

  // ---- customer / B2C app (PLACEHOLDER paths: the B2C teammate sets the real ones) ----
  track_order: (p) => ({ type: 'url', href: p.order_number ? `/orders/${encodeURIComponent(p.order_number)}` : '/orders' }),
  view_products: (p) => ({ type: 'url', href: `/products?search=${encodeURIComponent(p.query || '')}` }),
};

// Safety: only same-site relative paths, or origins you explicitly allow in VITE_ACTION_ALLOWED_ORIGINS.
const ALLOWED = (import.meta.env.VITE_ACTION_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
export function isSafeHref(href) {
  if (typeof href !== 'string') return false;
  if (href.startsWith('/') && !href.startsWith('//')) return true;           // same-site path
  try { return ALLOWED.includes(new URL(href).origin); } catch { return false; }
}

// Returns true if something was opened, false if the action is unknown/blocked.
export function openAction(action, { navigateTab } = {}) {
  const build = ACTION_ROUTES[action?.id];
  if (!build) return false;
  const target = build(action.params || {});
  if (target.type === 'tab' && navigateTab) { navigateTab(target.tab, target.params || {}); return true; }
  if (target.type === 'url' && isSafeHref(target.href)) { window.location.assign(target.href); return true; }
  return false;
}
