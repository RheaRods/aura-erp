import React from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { C, ChartTip, Donut, axisProps, gridProps, compact, num } from './charts';
import { money, words } from './states';
import { bucketize, countBy, day, monday, PLACED_PO, dateOfPo } from '../hooks/useOwnerData';

// Charts for the live Owner Console. Every number is computed from rows the ERP API returned; nothing is sample data.
const Empty = ({ children = 'Nothing to chart yet.' }) => <p className="grid h-40 place-items-center px-4 text-center text-sm text-ink-500">{children}</p>;

const STATUS_COLOR = {
  draft: C.slate, pending_approval: C.amber, approved: C.violet, sent: C.blue, confirmed: C.emerald, dispatched: C.cyan, out_for_delivery: C.cyan,
  delivered: '#2f9272', closed: '#8e8bab', declined: C.rose, cancelled: '#c45a74',
  matched: C.emerald, mismatch: C.rose, needs_review: C.amber, not_matched: C.violet, paid: C.emerald, pending: C.amber, processing: C.blue, rejected: C.rose,
};
const paint = (rows) => rows.map((r) => ({ ...r, color: STATUS_COLOR[r.name], name: words(r.name) }));

/** Ordered value per week/month. orders: all POs; only those really placed with a supplier count. */
export function ValueTrend({ orders, grain = 'week', n = 12 }) {
  const placed = orders.filter((p) => PLACED_PO.includes(p.status));
  const data = bucketize(placed, dateOfPo, (p) => p.total_amount, grain, n);
  if (!placed.length) return <Empty>No orders have been placed with suppliers in this period.</Empty>;
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs><linearGradient id="vt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.blue} stopOpacity={0.35} /><stop offset="100%" stopColor={C.blue} stopOpacity={0.02} /></linearGradient></defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
          <YAxis {...axisProps} tickFormatter={compact} width={52} />
          <Tooltip content={<ChartTip fmt={(v) => money(v)} />} />
          <Area type="monotone" dataKey="value" name="Ordered value" stroke={C.blue} strokeWidth={2.5} fill="url(#vt)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SupplierBars({ rows, limit = 6 }) {
  const data = [...rows].sort((a, b) => b.value - a.value).slice(0, limit);
  if (!data.length) return <Empty>No supplier spend to show yet.</Empty>;
  return (
    <div style={{ height: Math.max(150, data.length * 44 + 20) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} horizontal={false} vertical />
          <XAxis type="number" {...axisProps} tickFormatter={compact} />
          <YAxis type="category" dataKey="supplier" {...axisProps} width={112} tickFormatter={(s) => (s.length > 16 ? `${s.slice(0, 15)}…` : s)} />
          <Tooltip content={<ChartTip fmt={(v) => money(v)} />} cursor={{ fill: '#eeecf8' }} />
          <Bar dataKey="value" name="Ordered value" fill={C.blue} radius={[0, 8, 8, 0]} barSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Donut of how many rows fall in each status / category. */
export function CountDonut({ items, centerLabel = 'Total', colored = true, stack = false }) {
  if (!items.length) return <Empty />;
  const data = colored ? paint(items) : items;
  return <Donut data={data} fmt={num} centerValue={num(items.reduce((s, d) => s + d.value, 0))} centerLabel={centerLabel} stack={stack} />;
}
export const StatusDonut = ({ orders, ...p }) => <CountDonut items={countBy(orders, 'status')} centerLabel="orders" {...p} />;

/** Unpaid supplier invoices by the week they fall due; weeks already past are red. */
export function DueBars({ invoices }) {
  const unpaid = invoices.filter((i) => ['pending', 'processing'].includes(i.payment_status) && i.due_date);
  if (!unpaid.length) return <Empty>No unpaid invoices with a due date.</Empty>;
  const weeks = new Map();
  unpaid.forEach((i) => { const k = monday(i.due_date).getTime(); weeks.set(k, (weeks.get(k) || 0) + (Number(i.total) || 0)); });
  const today = day(new Date()).getTime();
  const data = [...weeks.entries()].sort((a, b) => a[0] - b[0]).slice(0, 10).map(([k, value]) => {
    const d = new Date(k);
    return { label: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), value, overdue: k + 7 * 864e5 <= today };
  });
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} tickFormatter={compact} width={52} />
          <Tooltip content={<ChartTip fmt={(v) => money(v)} />} cursor={{ fill: '#eeecf8' }} />
          <Bar dataKey="value" name="Falls due" radius={[8, 8, 0, 0]} barSize={28}>{data.map((d) => <Cell key={d.label} fill={d.overdue ? C.rose : C.blue} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const BANDS = [['Under ₹100', 0, 100], ['₹100–250', 100, 250], ['₹250–500', 250, 500], ['₹500–1,000', 500, 1000], ['₹1,000+', 1000, Infinity]];
export function PriceBands({ products }) {
  const data = BANDS.map(([name, lo, hi]) => ({ name, value: products.filter((p) => Number(p.selling_price) >= lo && Number(p.selling_price) < hi).length }));
  if (!products.length) return <Empty />;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="name" {...axisProps} interval={0} />
          <YAxis {...axisProps} allowDecimals={false} width={32} />
          <Tooltip content={<ChartTip fmt={num} />} cursor={{ fill: '#eeecf8' }} />
          <Bar dataKey="value" name="Products" fill={C.violet} radius={[8, 8, 0, 0]} barSize={32} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Audit entries per day (days that have entries, last 14). */
export function ActivityBars({ rows }) {
  if (!rows.length) return <Empty>No activity recorded yet.</Empty>;
  const m = new Map();
  rows.forEach((r) => { const k = day(r.created_at).getTime(); if (!Number.isNaN(k)) m.set(k, (m.get(k) || 0) + 1); });
  const data = [...m.entries()].sort((a, b) => a[0] - b[0]).slice(-14).map(([k, value]) => ({ label: new Date(k).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), value }));
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
          <YAxis {...axisProps} allowDecimals={false} width={32} />
          <Tooltip content={<ChartTip fmt={num} />} cursor={{ fill: '#eeecf8' }} />
          <Bar dataKey="value" name="Entries" fill={C.blue} radius={[8, 8, 0, 0]} barSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---- Charts for the Owner API (sales and stock). The numbers are exactly what the API returned. ----
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pointLabel = (date, interval) => {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m) return String(date);
  return interval === 'month' ? `${MON[m - 1]} ${String(y).slice(2)}` : `${String(d).padStart(2, '0')} ${MON[m - 1]}`;
};

/** Revenue per day / week / month. points: [{ date, revenue, orders, units }]. */
export function SalesTrend({ points, interval = 'day' }) {
  const data = (points || []).map((p) => ({ ...p, label: pointLabel(p.date, interval) }));
  if (!data.length || data.every((p) => !p.revenue)) return <Empty>No sales were recorded in this period.</Empty>;
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs><linearGradient id="st" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.emerald} stopOpacity={0.35} /><stop offset="100%" stopColor={C.emerald} stopOpacity={0.02} /></linearGradient></defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
          <YAxis {...axisProps} tickFormatter={compact} width={56} />
          <Tooltip content={<ChartTip fmt={(v) => money(v)} />} />
          <Area type="monotone" dataKey="revenue" name="Revenue" stroke={C.emerald} strokeWidth={2.5} fill="url(#st)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bars: rows are [{ label, value }]. Used for top products and categories. */
export function RevenueBars({ rows, color = C.blue, name = 'Revenue', empty = 'Nothing to show for this period.' }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div style={{ height: Math.max(150, rows.length * 40 + 20) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} horizontal={false} vertical />
          <XAxis type="number" {...axisProps} tickFormatter={compact} />
          <YAxis type="category" dataKey="label" {...axisProps} width={128} tickFormatter={(s) => (s.length > 18 ? `${s.slice(0, 17)}…` : s)} />
          <Tooltip content={<ChartTip fmt={(v) => money(v)} />} cursor={{ fill: '#eeecf8' }} />
          <Bar dataKey="value" name={name} fill={color} radius={[0, 8, 8, 0]} barSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const STOCK = [['in_stock', 'In stock', C.emerald], ['low', 'Low stock', C.amber], ['out', 'Out of stock', C.rose], ['unknown', 'No stock record', C.slate]];
export const STOCK_LABEL = Object.fromEntries(STOCK.map(([k, l]) => [k, l]));
export const STOCK_TONE = { in_stock: 'green', low: 'amber', out: 'red', unknown: 'slate' };

/** Donut of {in_stock, low, out, unknown, total} from /inventory/health. "No stock record" is its own slice: never counted as out of stock. */
export function StockDonut({ health }) {
  const items = STOCK.map(([k, name, color]) => ({ name, value: Number(health?.[k]) || 0, color })).filter((d) => d.value > 0);
  if (!items.length) return <Empty>There are no active products yet.</Empty>;
  return <Donut data={items} fmt={num} centerValue={num(health.total ?? items.reduce((s, d) => s + d.value, 0))} centerLabel="products" stack />;
}
