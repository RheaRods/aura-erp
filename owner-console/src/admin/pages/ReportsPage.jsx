import React, { useMemo, useState } from 'react';
import { ShoppingBag, IndianRupee, Receipt, Package, Warehouse, AlertTriangle, Clock, Truck, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, PageHead, DataTable, Tag, Btn, Select, Tabs, KpiGrid, inr, DemoChip } from '../ui';
import { C, ChartTip, Donut, Heatmap, LegendRow, ShareBar, StatCard, axisProps, compact, downloadCsv, gridProps, num } from '../charts';
import { HEATMAP, HOURS, SALES_PERIODS, SUPPLIER_SCORES, WEEKDAY_LABELS, buildMonthly, pctChange, salesFor } from '../analytics';
import { stockStatus } from '../data';

const Chart = ({ h = 280, children }) => <ResponsiveContainer width="100%" height={h}>{children}</ResponsiveContainer>;
const CAT_COLOR = { Grocery: C.blue, Beverages: C.amber, Household: C.cyan, 'Personal Care': C.violet, Stationery: C.emerald };
const STATUS_COLOR = { Pending: C.amber, Approved: C.blue, Ordered: C.violet, Received: C.emerald, Cancelled: C.slate };
const STOCK_COLOR = { 'In Stock': C.emerald, 'Low Stock': C.amber, 'Out of Stock': C.rose };

export default function ReportsPage({ products, pos }) {
  const [tab, setTab] = useState('Sales');
  const [period, setPeriod] = useState('Last 30 days');
  const days = SALES_PERIODS.find((p) => p.label === period).days;
  const S = useMemo(() => salesFor(days), [days]);

  /* ---------- inventory (live product list) ---------- */
  // The demo store sells far more than these 10 sample products, so only a tenth of the modelled sales is
  // counted against their stock. Remove SAMPLE_SHARE once real stock and sales data are connected.
  const SAMPLE_SHARE = 0.1;
  const monthlyUnits = Object.fromEntries(salesFor(30).products.map((p) => [p.sku, p.units * SAMPLE_SHARE]));
  const inv = products.map((p) => {
    const perDay = (monthlyUnits[p.sku] || 0) / 30;
    return { ...p, status: stockStatus(p), value: Math.round(p.stock * p.price * 0.8), cover: perDay ? Math.round(p.stock / perDay) : null, short: p.name.replace(/\s\d.*$/, '') };
  });
  const stockValue = inv.reduce((s, p) => s + p.value, 0);
  const statusCount = ['In Stock', 'Low Stock', 'Out of Stock'].map((s) => ({ name: s, value: inv.filter((p) => p.status === s).length, color: STOCK_COLOR[s] }));
  const valueByCat = Object.entries(inv.reduce((a, p) => ((a[p.category] = (a[p.category] || 0) + p.value), a), {})).map(([name, value]) => ({ name, value }));
  const atRisk = inv.filter((p) => p.cover != null).sort((a, b) => a.cover - b.cover).slice(0, 8);
  const avgCover = Math.round(inv.filter((p) => p.cover != null && p.stock > 0).reduce((s, p) => s + p.cover, 0) / Math.max(1, inv.filter((p) => p.stock > 0).length));
  const monthly = buildMonthly(0, {});
  const turnover = stockValue ? ((monthly[11].cogs * 12 * SAMPLE_SHARE) / stockValue).toFixed(1) : '-';

  /* ---------- procurement (live PO list) ---------- */
  const live = pos.filter((p) => p.status !== 'Cancelled');
  const spend = live.reduce((s, p) => s + p.amount, 0);
  const bySupplier = Object.entries(live.reduce((a, p) => ((a[p.supplier] = (a[p.supplier] || 0) + p.amount), a), {})).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const byStatus = Object.keys(STATUS_COLOR).map((s) => ({ name: s, value: pos.filter((p) => p.status === s).length, color: STATUS_COLOR[s] })).filter((x) => x.value > 0);
  const pending = pos.filter((p) => p.status === 'Pending');
  const avgOnTime = Math.round(SUPPLIER_SCORES.reduce((s, x) => s + x.onTime, 0) / SUPPLIER_SCORES.length);

  const exportCsv = () => {
    if (tab === 'Sales') downloadCsv('sales-products', ['Product', 'Category', 'Units', 'Sales', 'Gross profit'], S.products.map((p) => [p.name, p.category, p.units, p.revenue, p.profit]));
    else if (tab === 'Inventory') downloadCsv('inventory', ['Product', 'Stock', 'Reorder level', 'Value', 'Days of cover', 'Status'], inv.map((p) => [p.name, p.stock, p.reorder, p.value, p.cover ?? '', p.status]));
    else downloadCsv('purchase-orders', ['PO', 'Supplier', 'Date', 'Amount', 'Status'], pos.map((p) => [p.id, p.supplier, p.date, p.amount, p.status]));
  };

  return (
    <div className="procurement space-y-5">
      <PageHead title="Reports" sub="Sales, stock and purchasing, in charts.">
        <DemoChip />
        {tab === 'Sales' && (
          <Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {SALES_PERIODS.map((p) => <option key={p.label}>{p.label}</option>)}
          </Select>
        )}
        <Btn variant="outline" onClick={exportCsv}>Export CSV</Btn>
      </PageHead>
      <Tabs list={['Sales', 'Inventory', 'Procurement']} value={tab} onChange={setTab} />

      {tab === 'Sales' && (
        <>
          <KpiGrid cols={4}>
            <StatCard label="Sales" value={inr(S.sales)} delta={pctChange(S.sales, S.prevSales)} note="vs previous" icon={IndianRupee} tone="emerald" spark={S.sparkSales} />
            <StatCard label="Orders" value={num(S.orders)} delta={pctChange(S.orders, S.prevOrders)} note="vs previous" icon={ShoppingBag} tone="blue" spark={S.sparkOrders} />
            <StatCard label="Average basket" value={inr(S.basket)} delta={pctChange(S.basket, S.prevBasket)} note="per order" icon={Receipt} tone="violet" spark={S.sparkBasket} />
            <StatCard label="Units sold" value={num(S.units)} note={`${S.products[0].name}: top seller`} icon={Package} tone="amber" />
          </KpiGrid>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
              <Card title="Daily sales" action={<LegendRow items={[['This period', C.blue], ['Previous period', C.slate, true]]} />}>
                <Chart h={300}>
                  <AreaChart data={S.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.blue} stopOpacity={0.28} /><stop offset="100%" stopColor={C.blue} stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="label" {...axisProps} interval={Math.max(0, Math.round(S.series.length / 7) - 1)} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                    <Tooltip content={<ChartTip />} />
                    <Area dataKey="sales" name="This period" type="monotone" stroke={C.blue} strokeWidth={2.5} fill="url(#salesFill)" />
                    <Line dataKey="prev" name="Previous period" type="monotone" stroke={C.slate} strokeWidth={2} strokeDasharray="5 4" dot={false} />
                  </AreaChart>
                </Chart>
              </Card>
            </div>
            <Card title="Sales by store"><Donut data={S.stores} centerValue={compact(S.sales)} centerLabel="Total" height={170} stack /></Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Sales by category"><Donut data={S.categories.map((c) => ({ ...c, color: CAT_COLOR[c.name] }))} centerValue={compact(S.sales)} centerLabel="Total" /></Card>
            <Card title="Profit margin by category" action={<span className="text-xs text-ink-500">gross margin %</span>}>
              <Chart h={220}>
                <BarChart data={[...S.categories].sort((a, b) => b.margin - a.margin)} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} tickFormatter={(v) => `${v}%`} domain={[0, 50]} /><YAxis type="category" dataKey="name" {...axisProps} width={96} />
                  <Tooltip content={<ChartTip fmt={(v) => `${v}%`} />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="margin" name="Margin" radius={[0, 4, 4, 0]} maxBarSize={24}>
                    {S.categories.map((c) => <Cell key={c.name} fill={CAT_COLOR[c.name]} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Top products by sales">
              <Chart h={320}>
                <BarChart data={S.products.slice(0, 8)} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} tickFormatter={compact} /><YAxis type="category" dataKey="name" {...axisProps} width={150} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="revenue" name="Sales" radius={[0, 4, 4, 0]} maxBarSize={22}>
                    {S.products.slice(0, 8).map((p) => <Cell key={p.sku} fill={CAT_COLOR[p.category]} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
            <Card title="Average sales by weekday" action={<span className="text-xs text-ink-500">weekends are busiest</span>}>
              <Chart h={320}>
                <BarChart data={S.byWeekday} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="name" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="avg" name="Average sales" radius={[4, 4, 0, 0]} maxBarSize={40}>
                    {S.byWeekday.map((d, i) => <Cell key={d.name} fill={i >= 4 ? C.blue : '#b3a9fb'} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
              <Card title="Busiest times" action={<span className="text-xs text-ink-500">orders by day and hour</span>}>
                <Heatmap rows={WEEKDAY_LABELS} cols={HOURS} values={HEATMAP} />
              </Card>
            </div>
            <Card title="How customers pay"><Donut data={S.payments} centerValue={`${Math.round((S.payments[0].value / S.sales) * 100)}%`} centerLabel="UPI" height={170} stack /></Card>
          </div>

          <Card title="Product-wise sales" flush>
            <DataTable headers={['Product', 'Category', 'Units', 'Sales', 'Gross profit', 'Share']}
              rows={S.products.map((p) => [p.name, p.category, num(p.units), inr(p.revenue), inr(p.profit),
                <span key="s" className="flex items-center gap-2"><ShareBar pct={(p.revenue / S.sales) * 100 * 3} color={CAT_COLOR[p.category]} />{Math.round((p.revenue / S.sales) * 100)}%</span>])} />
          </Card>
        </>
      )}

      {tab === 'Inventory' && (
        <>
          <KpiGrid cols={4}>
            <StatCard label="Stock value" value={inr(stockValue)} note="valued at cost" icon={Warehouse} tone="blue" />
            <StatCard label="Needs attention" value={statusCount[1].value + statusCount[2].value} note={`${statusCount[2].value} out of stock`} icon={AlertTriangle} tone="rose" />
            <StatCard label="Stock cover" value={`${avgCover} days`} note="at current sales" icon={Clock} tone="amber" />
            <StatCard label="Stock turnover" value={`${turnover}x`} note="times a year" icon={RefreshCw} tone="emerald" />
          </KpiGrid>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Stock health"><Donut data={statusCount} fmt={(v) => `${v} ${v === 1 ? 'item' : 'items'}`} centerValue={inv.length} centerLabel="Products" /></Card>
            <Card title="Stock value by category">
              <Chart h={220}>
                <BarChart data={valueByCat} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="name" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="value" name="Value" radius={[4, 4, 0, 0]} maxBarSize={44}>
                    {valueByCat.map((c) => <Cell key={c.name} fill={CAT_COLOR[c.name]} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Stock vs reorder level" action={<LegendRow items={[['In stock', C.blue], ['Reorder level', C.amber]]} />}>
              <Chart h={320}>
                <BarChart data={inv} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="short" {...axisProps} interval={0} angle={-30} textAnchor="end" height={70} /><YAxis {...axisProps} width={36} />
                  <Tooltip content={<ChartTip fmt={(v) => `${v} units`} />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="stock" name="In stock" radius={[4, 4, 0, 0]} maxBarSize={22}>
                    {inv.map((p) => <Cell key={p.sku} fill={STOCK_COLOR[p.status] === C.emerald ? C.blue : STOCK_COLOR[p.status]} />)}
                  </Bar>
                  <Bar dataKey="reorder" name="Reorder level" fill={C.amber} fillOpacity={0.55} radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </Chart>
            </Card>
            <Card title="Running out soonest" action={<span className="text-xs text-ink-500">days of stock left</span>}>
              <Chart h={320}>
                <BarChart data={atRisk} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} /><YAxis type="category" dataKey="short" {...axisProps} width={110} />
                  <Tooltip content={<ChartTip fmt={(v) => `${v} days`} />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="cover" name="Days left" radius={[0, 4, 4, 0]} maxBarSize={22}>
                    {atRisk.map((p) => <Cell key={p.sku} fill={p.cover <= 3 ? C.rose : p.cover <= 14 ? C.amber : C.emerald} />)}
                  </Bar>
                </BarChart>
              </Chart>
              <p className="text-xs text-ink-500 mt-2">Red: 3 days or less · Amber: under 2 weeks · Green: comfortable.</p>
            </Card>
          </div>
          <Card title="Current Inventory" flush>
            <DataTable headers={['Product', 'Category', 'Stock', 'Reorder at', 'Days left', 'Value', 'Status']}
              rows={inv.map((p) => [p.name, p.category, p.stock, p.reorder, p.cover ?? '-', inr(p.value), <Tag key="s">{p.status}</Tag>])} />
          </Card>
        </>
      )}

      {tab === 'Procurement' && (
        <>
          <KpiGrid cols={4}>
            <StatCard label="Purchase spend" value={inr(spend)} note={`${live.length} orders`} icon={IndianRupee} tone="blue" />
            <StatCard label="Waiting for approval" value={pending.length} note={inr(pending.reduce((s, p) => s + p.amount, 0))} icon={Clock} tone="amber" />
            <StatCard label="Average order" value={inr(live.length ? Math.round(spend / live.length) : 0)} note="per purchase order" icon={Receipt} tone="violet" />
            <StatCard label="On-time delivery" value={`${avgOnTime}%`} note="across suppliers" icon={Truck} tone="emerald" />
          </KpiGrid>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Monthly purchases" action={<LegendRow items={[['Purchases', C.blue], ['Sales', C.slate, true]]} />}>
              <Chart>
                <ComposedChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="m" {...axisProps} interval={1} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="cogs" name="Purchases" fill={C.blue} radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Line dataKey="revenue" name="Sales" type="monotone" stroke={C.slate} strokeWidth={2} strokeDasharray="5 4" dot={false} />
                </ComposedChart>
              </Chart>
            </Card>
            <Card title="Orders by status"><Donut data={byStatus} fmt={(v) => `${v} PO`} centerValue={pos.length} centerLabel="Orders" /></Card>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Spend by supplier">
              <Chart h={260}>
                <BarChart data={bySupplier} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} tickFormatter={compact} /><YAxis type="category" dataKey="name" {...axisProps} width={140} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="value" name="Spend" fill={C.blue} radius={[0, 4, 4, 0]} maxBarSize={24} />
                </BarChart>
              </Chart>
            </Card>
            <Card title="Supplier scorecard" action={<LegendRow items={[['On-time %', C.emerald], ['Quality %', C.violet]]} />}>
              <Chart h={260}>
                <BarChart data={SUPPLIER_SCORES} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} domain={[70, 100]} tickFormatter={(v) => `${v}%`} /><YAxis type="category" dataKey="name" {...axisProps} width={140} />
                  <Tooltip content={<ChartTip fmt={(v) => `${v}%`} />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="onTime" name="On-time" fill={C.emerald} radius={[0, 4, 4, 0]} maxBarSize={14} />
                  <Bar dataKey="quality" name="Quality" fill={C.violet} radius={[0, 4, 4, 0]} maxBarSize={14} />
                </BarChart>
              </Chart>
            </Card>
          </div>
          <Card title="Purchase History" flush>
            <DataTable headers={['PO', 'Supplier', 'Date', 'Amount', 'Status']} rows={pos.map((p) => [p.id, p.supplier, p.date, inr(p.amount), <Tag key="s">{p.status}</Tag>])} />
          </Card>
        </>
      )}
    </div>
  );
}
