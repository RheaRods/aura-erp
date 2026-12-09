import React from 'react';
import { Wallet, ShoppingCart, Calculator, Boxes } from 'lucide-react';
import { Card, Kpi, KpiGrid } from './ui';
import { BackendOffline, Note, money } from './states';
import { SalesTrend, RevenueBars, StockDonut } from './live-charts';
import { useSalesSummary, useSalesTrend, useTopProducts, useSalesByCategory, useInventoryHealth } from '../hooks/useOwnerData';

// Blocks that show data from the Owner API. Each one says what is happening: loading, offline, refused (403) or failed.
// Nothing here estimates or fills in a number the API did not return.

const pct = (cur, prev) => (prev ? ((Number(cur) - Number(prev)) / Number(prev)) * 100 : null);
const n = (v) => Number(v).toLocaleString('en-IN');

/** Loading / error text for a query, or null when there is data to draw. */
export function QueryState({ q, what }) {
  if (q.loading && !q.data) return <p className="py-10 text-center text-sm text-ink-500" role="status">Loading {what}…</p>;
  if (q.offline) return <p className="py-10 text-center text-sm text-ink-500">{what[0].toUpperCase() + what.slice(1)} appear here once the backend is connected.</p>;
  if (q.error) return <p role="alert" className="py-10 text-center text-sm text-rose-600">{q.error}</p>;
  return null;
}

export const intervalFor = (days) => (days <= 31 ? 'day' : days <= 120 ? 'week' : 'month');

export function SalesKpis({ range, label }) {
  const s = useSalesSummary(range);
  const d = s.data;
  const show = (f) => (s.loading && !d ? '…' : s.error || !d ? '—' : f(d));
  const aov = d && d.average_order_value != null ? money(d.average_order_value) : '—';
  return (
    <>
      {s.offline && <BackendOffline />}
      {s.error && !s.offline && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{s.error}</p>}
      <KpiGrid cols={4}>
        <Kpi label="Revenue" value={show((x) => money(x.revenue))} icon={Wallet} tone="emerald" delta={d?.previous ? pct(d.revenue, d.previous.revenue) : null}
          note={d?.previous ? `vs previous ${label}` : label} />
        <Kpi label="Orders" value={show((x) => n(x.orders))} icon={ShoppingCart} tone="blue" delta={d?.previous ? pct(d.orders, d.previous.orders) : null}
          note={d?.previous ? `vs previous ${label}` : 'distinct orders'} />
        <Kpi label="Average order value" value={show(() => aov)} icon={Calculator} tone="amber" delta={d?.previous ? pct(d.average_order_value, d.previous.average_order_value) : null}
          note="revenue ÷ orders" />
        <Kpi label="Units sold" value={show((x) => n(x.units))} icon={Boxes} tone="violet" delta={d?.previous ? pct(d.units, d.previous.units) : null}
          note={d ? `${d.from} to ${d.to}` : label} />
      </KpiGrid>
      {d?.basis && <Note>Revenue is revenue, not profit: the ERP has no cost or expense data for sales. {d.basis}.</Note>}
    </>
  );
}

export function SalesTrendCard({ range, interval, className = '' }) {
  const t = useSalesTrend(range, interval);
  const words = { day: 'per day', week: 'per week', month: 'per month' }[interval];
  return (
    <Card className={className} title={`Revenue ${words}`} action={<span className="text-xs text-ink-500">{range.from} to {range.to}</span>}>
      {QueryState({ q: t, what: 'the sales trend' }) || <SalesTrend points={t.data?.points} interval={interval} />}
    </Card>
  );
}

export function TopProductsCard({ range, limit = 8, className = '' }) {
  const t = useTopProducts(range, limit);
  const rows = (t.data?.items || []).map((i) => ({ label: i.name || i.sku || `Product ${i.product_id}`, value: i.revenue, units: i.units }));
  return (
    <Card className={className} title="Top products by revenue" action={<span className="text-xs text-ink-500">top {limit}</span>}>
      {QueryState({ q: t, what: 'top products' }) || <RevenueBars rows={rows} color="#5546e0" empty="No products were sold in this period." />}
    </Card>
  );
}

export function CategoryCard({ range, className = '' }) {
  const c = useSalesByCategory(range);
  const rows = (c.data?.items || []).map((i) => ({ label: i.category, value: i.revenue }));
  return (
    <Card className={className} title="Revenue by category">
      {QueryState({ q: c, what: 'category sales' }) || (
        <>
          <RevenueBars rows={rows} color="#57b894" empty="No categorised sales in this period." />
          {c.data?.unmapped_revenue > 0 && <p className="mt-3 text-xs text-ink-500">{money(c.data.unmapped_revenue)} of revenue is from products with no category, so it is not in the bars above.</p>}
        </>
      )}
    </Card>
  );
}

export function InventoryHealthCard({ className = '' }) {
  const h = useInventoryHealth();
  return (
    <Card className={className} title="Inventory health" action={<span className="text-xs text-ink-500">active products</span>}>
      {QueryState({ q: h, what: 'inventory health' }) || (
        <>
          <StockDonut health={h.data} />
          {h.data?.unknown > 0 && <p className="mt-3 text-xs text-ink-500">{h.data.unknown} product{h.data.unknown === 1 ? ' has' : 's have'} no stock record yet. They are shown as "No stock record", not as out of stock.</p>}
        </>
      )}
    </Card>
  );
}
