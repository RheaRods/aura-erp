import React, { useCallback, useEffect, useState } from 'react';
import { TrendingUp, RefreshCw, AlertTriangle, ShoppingCart } from 'lucide-react';
import api from '../lib/api';
import { AreaTrend, BarList, ColumnChart, StatTile, inr, inrShort, num } from '../components/charts/Charts';

/*
 * Sales. READ ONLY: everything here comes from the sales_order table in Supabase.
 *
 * The POS terminal that used to live on this page has been removed. It was mock
 * data that never reached the database, and new sales will arrive from the real
 * store system later.
 *
 * Every period is anchored on the LATEST SALE in the data, not on today's date,
 * because the demo sales stop on 30 Nov 2026. The header says which dates are shown.
 */

const RANGES = [
  { id: 7, label: '7 days' },
  { id: 30, label: '30 days' },
  { id: 90, label: '90 days' },
  { id: 0, label: 'All time' },
];

const METRICS = [
  { id: 'revenue', label: 'Revenue', format: inr, tick: inrShort },
  { id: 'units', label: 'Units', format: num, tick: num },
  { id: 'orders', label: 'Orders', format: num, tick: num },
];

function Card({ title, subtitle, children, className = '' }) {
  return (
    <div className={`bg-white rounded-xl p-5 border border-slate-200 shadow-xs ${className}`}>
      <h3 className="font-bold text-slate-900 text-base">{title}</h3>
      {subtitle && <p className="text-xs text-slate-500 mt-0.5 mb-3">{subtitle}</p>}
      <div className={subtitle ? '' : 'mt-4'}>{children}</div>
    </div>
  );
}

export function Sales() {
  const [tab, setTab] = useState('overview');
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('revenue');

  const [data, setData] = useState(null);
  const [orders, setOrders] = useState(null);
  const [state, setState] = useState({ loading: true, error: null });

  const load = useCallback(async () => {
    setState({ loading: true, error: null });
    try {
      // Two requests, sent together so the round trips overlap.
      const [analytics, orderList] = await Promise.all([
        api.get('/api/sales/analytics', { query: { days } }),
        api.get('/api/sales/orders', { query: { per_page: 100 } }),
      ]);
      setData(analytics);
      setOrders(orderList);
      setState({ loading: false, error: null });
    } catch (err) {
      setState({ loading: false, error: err.message });
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const chosen = METRICS.find((m) => m.id === metric) || METRICS[0];
  const period = data?.period;
  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Sales</h2>
          <p className="text-sm text-slate-500 mt-1">
            {period
              ? <>Showing {period.from} to {period.to} ({period.days} days), compared with {period.compared_with.from} to {period.compared_with.to}.</>
              : 'Historical sales recorded in the database.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-slate-200 p-1 rounded-lg">
            {RANGES.map((r) => (
              <button key={r.id} onClick={() => setDays(r.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${days === r.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>
                {r.label}
              </button>
            ))}
          </div>
          <button onClick={load} disabled={state.loading} title="Reload"
            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw className={`w-4 h-4 ${state.loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex bg-slate-200 p-1 rounded-lg w-fit">
        {[['overview', 'Overview'], ['orders', 'Order log']].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
            {label}
          </button>
        ))}
      </div>

      {state.error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm flex items-center justify-between gap-3">
          <span>Could not load sales: {state.error}</span>
          <button onClick={load} className="font-semibold underline flex-shrink-0">Retry</button>
        </div>
      )}
      {state.loading && !state.error && <p className="text-sm text-slate-500">Loading sales from the database…</p>}

      {/* The newest sale is older than today: say so rather than let the figures mislead. */}
      {period && period.days_since_last_sale > 1 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            The most recent sale in the database is {period.data_last}, {period.days_since_last_sale} days ago.
            Periods are counted back from that date, not from today, so the figures stay comparable.
          </span>
        </div>
      )}

      {data?.empty && <p className="text-sm text-slate-500">There are no sales in the database yet.</p>}

      {tab === 'overview' && summary && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatTile label="Revenue" value={summary.revenue} previous={summary.previous.revenue} format={inr} />
            <StatTile label="Orders" value={summary.orders} previous={summary.previous.orders} format={num} />
            <StatTile label="Units sold" value={summary.units} previous={summary.previous.units} format={num} />
            <StatTile label="Average order" value={summary.avg_order_value} format={inr} hint="revenue ÷ orders" />
          </div>

          <Card title={`${chosen.label} over time`} subtitle="Hover the chart to read any day. The marked point is the best day in this period.">
            <div className="flex bg-slate-100 p-1 rounded-lg w-fit mb-4">
              {METRICS.map((m) => (
                <button key={m.id} onClick={() => setMetric(m.id)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${metric === m.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
                  {m.label}
                </button>
              ))}
            </div>
            <AreaTrend data={data.daily} yKey={chosen.id} format={chosen.format} tickFormat={chosen.tick} />
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card title="Best selling products" subtitle="By revenue in this period. Longest bar sells most.">
              <BarList items={data.top_products} labelKey="name" valueKey="revenue"
                       sub={(p) => `${num(p.units)} units · ${p.sku || 'no SKU'}`} />
            </Card>
            <Card title="Sales by category" subtitle="Where the money comes from, ranked.">
              <BarList items={data.categories} labelKey="category" valueKey="revenue"
                       sub={(c) => `${num(c.units)} units`} />
            </Card>
          </div>

          <Card title="Which days sell best" subtitle="Total for each weekday across the whole period.">
            <ColumnChart data={data.weekday} labelKey="day" valueKey="revenue" format={inr} />
          </Card>
        </>
      )}

      {tab === 'orders' && orders && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatTile label="Orders in history" value={orders.summary.orders} format={num} hint="whole database" />
            <StatTile label="Total sales" value={orders.summary.revenue} format={inr} hint="whole database" />
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
              <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">Period on record</span>
              <p className="text-sm font-semibold text-slate-900 mt-3">{orders.summary.first_date} to {orders.summary.last_date}</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Order ID</th>
                    <th className="px-6 py-3">Products</th>
                    <th className="px-6 py-3">Units</th>
                    <th className="px-6 py-3">Total amount</th>
                    <th className="px-6 py-3">Store</th>
                    <th className="px-6 py-3">Date</th>
                    <th className="px-6 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.orders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="px-6 py-4 font-medium text-slate-900">{o.id}</td>
                      <td className="px-6 py-4">{o.lines}</td>
                      <td className="px-6 py-4">{o.items}</td>
                      <td className="px-6 py-4 font-semibold text-slate-900 tabular-nums">{inr(o.total)}</td>
                      <td className="px-6 py-4">{o.store || '—'}</td>
                      <td className="px-6 py-4 text-slate-500 text-xs">{o.date}</td>
                      <td className="px-6 py-4">
                        <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Showing the latest {orders.orders.length} of {num(orders.summary.orders)} orders.
            Status reads “Completed” for every row because the sales_order table has no status column.
          </p>
        </div>
      )}
    </div>
  );
}