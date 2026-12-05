import React, { useCallback, useEffect, useState } from 'react';
import '@fontsource-variable/urbanist';
import '@/modules/procurement/procurement.css';
import { CalendarDays, Receipt, ShoppingBag, TrendingUp, TriangleAlert, Wallet } from 'lucide-react';
import api from '@/lib/api';
import { Button, Card, ErrorNote, Notice, StatusBadge, Table } from '@/modules/procurement/components/ui';
import {
  Area, Bars, Board, PageHead, PanelFoot, PanelHead, Split, StatCard, StatRow, Tiles,
} from '@/modules/procurement/components/board';
import { AreaTrend, BarList, ColumnChart, inr as inrFull, inrShort, num } from '@/components/charts/Charts';
import { inr, inrWhole } from '@/modules/procurement/utils/format';
import { TabSwitch } from '@/components/ui/TabSwitch';

/*
 * Sales. Everything comes from the sales_order table. READ ONLY: nothing on
 * this page changes a record.
 *
 * Every period is counted back from the LATEST SALE in the data, not from
 * today, because the demo sales stop on 30 Nov. Counting from today would make
 * every figure read low, and the header says which dates are shown.
 *
 * The POS terminal that used to sit here has gone: it was mock data that never
 * reached the database, and real sales will arrive from the store system.
 */

const RANGES = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 0, label: 'All time' },
];

const METRICS = {
  revenue: { label: 'Money taken', format: inrFull, tick: inrShort },
  units: { label: 'Units sold', format: num, tick: num },
  orders: { label: 'Orders', format: num, tick: num },
};

export function Sales() {
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('revenue');
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState(null);
  const [state, setState] = useState({ loading: true, error: null });

  const load = useCallback(async () => {
    setState({ loading: true, error: null });
    try {
      const [analytics, orderList] = await Promise.all([
        api.get('/api/sales/analytics', { query: { days } }),
        api.get('/api/sales/orders', { query: { per_page: 60 } }),
      ]);
      setData(analytics);
      setOrders(orderList);
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: e.message });
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const period = data?.period;
  const sum = data?.summary;
  const daily = data?.daily || [];
  const chosen = METRICS[metric];
  const spark = daily.slice(-14);

  const panel = (p) => (
    <>
      <PanelHead over={<span className="font-semibold">{p.sku || 'No SKU'}</span>} title={p.name} />
      <Tiles items={[
        ['Money taken', inr(p.revenue)],
        ['Units sold', num(p.units)],
        ['Per unit', p.units ? inr(p.revenue / p.units) : '—'],
        ['Share of sales', sum?.revenue ? `${Math.round((p.revenue / sum.revenue) * 100)}%` : '—'],
      ]} />
      <p className="mt-4 text-[15px] text-white/90">
        Between {period?.from} and {period?.to} this was one of your best sellers.
      </p>
      <PanelFoot text="Nothing to do here: this page only shows what has already been sold." />
    </>
  );

  return (
    <div className="procurement -mx-2 md:-mx-4 -my-1 md:-my-4 rounded-[32px] bg-page p-3 sm:p-5 md:p-6">
      <PageHead
        title="Sales"
        subtitle={period
          ? `${period.from} to ${period.to} · compared with ${period.compared_with.from} to ${period.compared_with.to}`
          : 'What the shop has already sold.'}
        actions={
          <TabSwitch label="How far back to look" value={days} onChange={setDays} tabs={RANGES} />
        }
      />

      {state.error && <div className="mb-4"><ErrorNote>{state.error} <button type="button" onClick={load} className="font-semibold underline">Try again</button></ErrorNote></div>}

      {period && period.days_since_last_sale > 1 && (
        <div className="mb-5">
          <Notice tone="amber">
            <span className="flex items-start gap-2">
              <TriangleAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>The newest sale on record is {period.data_last}, {period.days_since_last_sale} days ago. Periods are counted back from that day, not today, so the figures stay comparable.</span>
            </span>
          </Notice>
        </div>
      )}

      {sum && (
        <StatRow>
          <StatCard label="Money taken" icon={Wallet} value={inrWhole(sum.revenue)}
                    note={changeNote(sum.revenue, sum.previous.revenue)}>
            <Area values={spark.map((d) => d.revenue)} label="Money taken over the last two weeks" />
          </StatCard>

          <StatCard label="Orders" icon={Receipt} value={num(sum.orders)} unit="orders"
                    note={changeNote(sum.orders, sum.previous.orders)}>
            <Area values={spark.map((d) => d.orders)} label="Orders over the last two weeks" />
          </StatCard>

          <StatCard label="Units sold" icon={ShoppingBag} tone="green" value={num(sum.units)} unit="units"
                    note={changeNote(sum.units, sum.previous.units)}>
            <Bars items={(data.weekday || []).map((w) => ({ label: w.day.slice(0, 2), value: w.units, title: `${w.day}: ${num(w.units)} units` }))} />
          </StatCard>

          <StatCard label="Average order" icon={TrendingUp} value={inr(sum.avg_order_value)}
                    note="money taken ÷ orders">
            <Split parts={[
              { label: 'Orders', value: sum.orders, className: 'bg-iris-500' },
              { label: 'Extra units', value: Math.max(0, sum.units - sum.orders), className: 'bg-amber-400' },
            ]} />
          </StatCard>
        </StatRow>
      )}

      {data?.top_products?.length > 0 && (
        <Board
          title="Your best sellers"
          filters={
            <TabSwitch
              label="What to chart"
              value={metric}
              onChange={setMetric}
              tabs={Object.entries(METRICS).map(([k, m]) => ({ value: k, label: m.label }))}
            />
          }
          list={{ loading: state.loading, error: null, offline: false }}
          rows={data.top_products}
          rowKey={(p) => p.product_id}
          onOpen={() => {}}
          emptyTitle="No sales yet"
          emptyText="Nothing has been sold in this period."
          row={(p) => ({
            name: p.name,
            sub: `${num(p.units)} units${p.sku ? ` · ${p.sku}` : ''}`,
            value: inr(p.revenue),
            badge: <StatusBadge dark label={`#${data.top_products.indexOf(p) + 1}`} />,
          })}
          detail={panel}
        />
      )}

      <div className="mt-5">
        <Card title={`${chosen.label} day by day`} subtitle="Hover anywhere on the line to read that day. The marked point is the best day of the period.">
          <div className="px-5 pb-5">
            <AreaTrend data={daily} yKey={metric} format={chosen.format} tickFormat={chosen.tick} />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-5">
        <Card title="Where the money comes from" subtitle="Each category, biggest first.">
          <div className="px-5 pb-5">
            <BarList items={data?.categories || []} labelKey="category" valueKey="revenue" sub={(c) => `${num(c.units)} units`} />
          </div>
        </Card>
        <Card title="Which days sell best" subtitle="Every Monday added together, every Tuesday, and so on.">
          <div className="px-5 pb-5">
            <ColumnChart data={data?.weekday || []} labelKey="day" valueKey="revenue" format={inrFull} />
          </div>
        </Card>
      </div>

      {orders && (
        <div className="mt-5">
          <Card
            title="Every order"
            subtitle={`The latest ${orders.orders.length} of ${num(orders.summary.orders)} orders, from ${orders.summary.first_date} to ${orders.summary.last_date}.`}
            actions={<Button onClick={load} busy={state.loading}>Reload</Button>}
          >
            <Table
              columns={[
                { key: 'id', label: 'Order', render: (o) => <span className="font-semibold text-ink-900">{o.id}</span> },
                { key: 'lines', label: 'Products', render: (o) => num(o.lines) },
                { key: 'items', label: 'Units', render: (o) => num(o.items) },
                { key: 'total', label: 'Total', align: 'right', render: (o) => <span className="font-bold text-ink-900">{inr(o.total)}</span> },
                { key: 'store', label: 'Store', render: (o) => o.store || '—' },
                { key: 'date', label: 'When', render: (o) => <span className="text-ink-500">{o.date}</span> },
                { key: 'status', label: '', render: () => <StatusBadge tone="green" label="completed" /> },
              ]}
              rows={orders.orders}
              rowKey={(o) => o.id}
            />
            <p className="px-5 py-4 text-[13px] text-ink-500">
              Every order reads “completed” because the sales table keeps no status. It is a label, not data.
            </p>
          </Card>
        </div>
      )}

      {state.loading && !data && (
        <div className="flex items-center gap-3 text-ink-500 mt-5">
          <CalendarDays className="w-4 h-4" /> Reading the sales history…
        </div>
      )}
    </div>
  );
}

/** "12.4% more than the period before", or honest silence when there is nothing to compare. */
function changeNote(now, before) {
  const a = Number(now) || 0;
  const b = Number(before);
  if (!Number.isFinite(b) || b <= 0) return 'no earlier period to compare';
  const pct = ((a - b) / b) * 100;
  if (Math.abs(pct) < 0.05) return 'the same as the period before';
  return `${Math.abs(pct).toFixed(1)}% ${pct > 0 ? 'more' : 'less'} than the period before`;
}

export default Sales;
