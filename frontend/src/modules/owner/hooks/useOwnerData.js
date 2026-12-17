// Read-only data hooks for the live Owner Console. They use the existing Laravel procurement API (procurementApi),
// the same layer the Procurement module uses. Nothing here invents a route. See OWNER_API_CONTRACT.md for what is missing.
import { useApi } from '@/modules/procurement/hooks/useApi';
import procurementApi from '@/modules/procurement/api/procurementApi';
import ownerApi from '../api/ownerApi';

export const useApprovals = () => useApi((o) => procurementApi.listApprovals(o), [], { live: true });
export const usePurchaseOrders = () => useApi((o) => procurementApi.listPurchaseOrders({ per_page: 100 }, o), [], { live: true });
export const useAudit = (query) => useApi((o) => procurementApi.listAudit(query, o), [JSON.stringify(query)]);
export const useProducts = (search) => useApi((o) => procurementApi.listProducts(search ? { search } : undefined, o), [search || '']);

// "Open" = ordered but not finished. Documented in OWNER_API_CONTRACT.md (section "KPI definitions").
export const OPEN_PO = ['draft', 'pending_approval', 'approved', 'sent', 'confirmed', 'dispatched', 'out_for_delivery'];
// Ordered value counts only orders that were really placed with a supplier.
export const PLACED_PO = ['sent', 'confirmed', 'dispatched', 'out_for_delivery', 'delivered', 'closed'];
export const INVOICE_ATTENTION = ['mismatch', 'needs_review', 'not_matched'];
export const sum = (rows, f) => rows.reduce((s, r) => s + (Number(f(r)) || 0), 0);

// Supplier invoices: the backend exposes them per purchase order only (PO detail). Fetch the details of the POs that
// have an invoice, newest first, capped so the page stays quick.
export const INVOICE_PO_CAP = 30;
// The backend only returns invoices for orders that have reached these stages, so only those are worth a detail call.
const INVOICE_STAGES = ['confirmed', 'dispatched', 'out_for_delivery', 'delivered', 'closed'];

async function readInvoices(signal) {
  const list = await procurementApi.listPurchaseOrders({ per_page: 100 }, { signal });
  const withInvoice = (list.data || []).filter((p) => p.invoice_status && INVOICE_STAGES.includes(p.status));
  const picked = withInvoice.slice(0, INVOICE_PO_CAP);
  const details = await Promise.allSettled(picked.map((p) => procurementApi.getPurchaseOrder(p.id, { signal })));
  const invoices = [];
  let failed = 0;
  details.forEach((d, i) => {
    if (d.status !== 'fulfilled') { failed += 1; return; }
    const po = picked[i];
    (d.value.invoices || []).forEach((inv) => invoices.push({ ...inv, po_id: po.id, po_number: po.po_number, supplier: po.supplier?.name || '—', po_status: po.status }));
  });
  return { invoices, posWithInvoice: withInvoice.length, capped: withInvoice.length > picked.length, failed, scanned: list.data?.length || 0, totalPos: list.meta?.total ?? list.data?.length ?? 0 };
}

// Not `async` on purpose: useApi calls this with { peek: true } and treats anything but `undefined` as cached data.
// An async function would return a Promise there and the page would show that Promise as its data.
export function loadSupplierInvoices({ signal, peek } = {}) {
  if (peek) return undefined;
  return readInvoices(signal);
}

// ---- time buckets for charts (all from real rows) ----
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const monday = (d) => { const x = day(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const dateOfPo = (p) => new Date(p.order_date || p.created_at);

/** Sum `pick(row)` per week (grain 'week', `n` weeks ending this week) or per month ('month'). Empty buckets stay (value 0). */
export function bucketize(rows, getDate, pick, grain = 'week', n = 12) {
  const now = new Date();
  const buckets = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    if (grain === 'week') { const s = monday(now); s.setDate(s.getDate() - 7 * i); buckets.push({ start: s, label: `${String(s.getDate()).padStart(2, '0')} ${MONTHS[s.getMonth()]}`, value: 0, count: 0 }); }
    else { const s = new Date(now.getFullYear(), now.getMonth() - i, 1); buckets.push({ start: s, label: `${MONTHS[s.getMonth()]} ${String(s.getFullYear()).slice(2)}`, value: 0, count: 0 }); }
  }
  rows.forEach((r) => {
    const t = getDate(r).getTime();
    if (Number.isNaN(t)) return;
    for (let i = buckets.length - 1; i >= 0; i -= 1) {
      if (t >= buckets[i].start.getTime()) { buckets[i].value += Number(pick(r)) || 0; buckets[i].count += 1; break; }
    }
  });
  return buckets;
}
export const countBy = (rows, key) => {
  const m = new Map();
  rows.forEach((r) => { const k = typeof key === 'function' ? key(r) : r[key]; if (k != null && k !== '') m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
};
export { day, monday };

// ---- Owner API (sales, inventory, activity): see ownerApi.js and OWNER_API_CONTRACT.md ----
export const useSalesSummary = (range) => useApi(ownerApi.salesSummary(range), [range.from, range.to]);
export const useSalesTrend = (range, interval) => useApi(ownerApi.salesTrend(range, interval), [range.from, range.to, interval]);
export const useTopProducts = (range, limit = 10, orderBy = 'revenue') => useApi(ownerApi.topProducts(range, limit, orderBy), [range.from, range.to, limit, orderBy]);
export const useSalesByCategory = (range) => useApi(ownerApi.byCategory(range), [range.from, range.to]);
export const useInventoryHealth = () => useApi(ownerApi.inventoryHealth(), []);
export const useInventory = (query) => useApi(ownerApi.inventory(query), [JSON.stringify(query)]);
export const useActivity = (query) => useApi(ownerApi.activity(query), [JSON.stringify(query)]);
