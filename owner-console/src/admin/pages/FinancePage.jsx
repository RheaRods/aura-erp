import React, { useMemo, useState } from 'react';
import { Plus, TrendingUp, PiggyBank, Wallet, Landmark, Receipt, Percent, CircleDollarSign } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Area, AreaChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { Card, PageHead, DataTable, Tag, Btn, Select, Tabs, KpiGrid, FormModal, inr, DemoChip } from '../ui';
import { C, ChartTip, Delta, Donut, Gauge, LegendRow, SERIES, SplitBar, StatCard, axisProps, compact, downloadCsv, gridProps } from '../charts';
import { COLLECTIONS, EXPENSE_BUDGET, EXPENSE_CATS, buildMonthly, pctChange, totals, withBalance } from '../analytics';

const EXPENSE_FIELDS = [
  { name: 'name', label: 'Expense' },
  { name: 'category', label: 'Category', type: 'select', options: EXPENSE_CATS },
  { name: 'amount', label: 'Amount (₹)', type: 'number' },
  { name: 'date', label: 'Date', type: 'date' },
];
const PERIODS = { 'This month': 1, 'Last 3 months': 3, 'Last 6 months': 6, 'Last 12 months': 12 };
const CAT_COLOR = { Fixed: C.blue, Payroll: C.violet, Utilities: C.amber, Operations: C.cyan, Marketing: C.emerald };
const AS_OF = new Date(2026, 9, 31);                      // demo "today" for invoice ageing
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const parseDate = (s) => { const [d, m, y] = s.split(' '); return new Date(Number(y), MONTHS[m], Number(d)); };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const Chart = ({ h = 280, children }) => <ResponsiveContainer width="100%" height={h}>{children}</ResponsiveContainer>;

export default function FinancePage({ initialTab, expenses, invoices, pos = [], onAddExpense }) {
  const [tab, setTab] = useState(['Overview', 'Profit & Loss', 'Expenses', 'Invoices'].includes(initialTab) ? initialTab : 'Overview');
  const [period, setPeriod] = useState('This month');
  const [modal, setModal] = useState(false);

  const totalExp = expenses.reduce((s, e) => s + e.amount, 0);
  const expByCat = useMemo(() => expenses.reduce((a, e) => ((a[e.category] = (a[e.category] || 0) + e.amount), a), {}), [expenses]);
  const monthly = useMemo(() => withBalance(buildMonthly(totalExp, expByCat)), [totalExp, expByCat]);

  const n = PERIODS[period];
  const cur = monthly.slice(-n);
  const prev = n < 12 ? monthly.slice(-2 * n, -n) : [];
  const T = totals(cur);
  const P = prev.length ? totals(prev) : null;
  const d = (k) => (P ? pctChange(T[k], P[k]) : null);
  const trend = monthly.slice(-Math.max(n, 6)).map((r) => ({ ...r, costs: r.cogs + r.opex, gm: pct(r.gross, r.revenue), nm: pct(r.net, r.revenue) }));
  const spark = (k) => monthly.map((r) => r[k]);

  const receivables = invoices.filter((i) => i.status !== 'Paid').reduce((s, i) => s + i.amount, 0);
  const overdueCount = invoices.filter((i) => i.status === 'Overdue').length;
  const invByStatus = ['Paid', 'Due', 'Overdue'].map((s) => ({ name: s, value: invoices.filter((i) => i.status === s).reduce((a, i) => a + i.amount, 0), color: { Paid: C.emerald, Due: C.amber, Overdue: C.rose }[s] })).filter((x) => x.value > 0);
  const openPOs = pos.filter((p) => ['Pending', 'Approved', 'Ordered'].includes(p.status));
  const payByStatus = ['Pending', 'Approved', 'Ordered'].map((s) => ({ name: s, value: pos.filter((p) => p.status === s).reduce((a, p) => a + p.amount, 0) }));
  const expRows = EXPENSE_CATS.map((c) => ({ name: c, value: expByCat[c] || 0, color: CAT_COLOR[c] })).filter((x) => x.value > 0);
  const budgetRows = EXPENSE_CATS.map((c) => ({ name: c, budget: EXPENSE_BUDGET[c], actual: expByCat[c] || 0 }));
  const totalBudget = Object.values(EXPENSE_BUDGET).reduce((s, v) => s + v, 0);
  const topCat = [...expRows].sort((a, b) => b.value - a.value)[0];

  const aging = [['0-30 days', 0, 30], ['31-60 days', 31, 60], ['61-90 days', 61, 90], ['90+ days', 91, 9999]].map(([name, lo, hi]) => ({
    name, value: invoices.filter((i) => i.status !== 'Paid').filter((i) => { const days = Math.floor((AS_OF - parseDate(i.date)) / 864e5); return days >= lo && days <= hi; }).reduce((s, i) => s + i.amount, 0),
  }));
  const byCustomer = Object.values(invoices.reduce((a, i) => {
    a[i.customer] = a[i.customer] || { name: i.customer, Paid: 0, Due: 0, Overdue: 0 };
    a[i.customer][i.status] += i.amount; return a;
  }, {}));

  const waterfall = (() => {
    const gross = T.gross, netPos = Math.max(T.net, 0), expBase = Math.max(gross - T.opex, 0);
    return [
      { name: 'Revenue', base: 0, value: T.revenue, real: T.revenue, color: C.blue },
      { name: 'Cost of goods', base: T.revenue - T.cogs, value: T.cogs, real: -T.cogs, color: C.amber },
      { name: 'Gross profit', base: 0, value: gross, real: gross, color: C.cyan },
      { name: 'Expenses', base: expBase, value: gross - expBase, real: -T.opex, color: C.rose },
      { name: 'Net profit', base: 0, value: netPos, real: T.net, color: T.net >= 0 ? C.emerald : C.rose },
    ];
  })();

  const exportCsv = () => downloadCsv('finance-' + period.toLowerCase().replace(/\s+/g, '-'),
    ['Month', 'Revenue', 'Cost of goods', 'Gross profit', 'Expenses', 'Net profit', 'GST payable'],
    cur.map((r) => [r.m, r.revenue, r.cogs, r.gross, r.opex, r.net, r.gstPay]));

  return (
    <div className="procurement space-y-5">
      <PageHead title="Finance" sub="Profit, cash, expenses and receivables at a glance.">
        <DemoChip />
        <Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {Object.keys(PERIODS).map((p) => <option key={p}>{p}</option>)}
        </Select>
        <Btn variant="outline" onClick={exportCsv}>Export CSV</Btn>
      </PageHead>

      <KpiGrid cols={3}>
        <StatCard label="Revenue" value={inr(T.revenue)} delta={d('revenue')} note={P ? 'vs previous period' : null} icon={TrendingUp} tone="emerald" spark={spark('revenue')} />
        <StatCard label="Gross profit" value={inr(T.gross)} delta={d('gross')} note={`${pct(T.gross, T.revenue)}% margin`} icon={CircleDollarSign} tone="blue" spark={spark('gross')} />
        <StatCard label="Net profit" value={inr(T.net)} delta={d('net')} note={`${pct(T.net, T.revenue)}% margin`} icon={PiggyBank} tone="emerald" spark={spark('net')} />
        <StatCard label="Expenses" value={inr(T.opex)} delta={d('opex')} invert note="rent, payroll, bills" icon={Wallet} tone="rose" spark={spark('opex')} />
        <StatCard label="Receivables" value={inr(receivables)} note={`${overdueCount} overdue`} icon={Receipt} tone="amber" />
        <StatCard label="GST payable" value={inr(T.gstPay)} delta={d('gstPay')} invert note="due on the 20th" icon={Landmark} tone="violet" spark={spark('gstPay')} />
      </KpiGrid>

      <Tabs list={['Overview', 'Profit & Loss', 'Expenses', 'Invoices']} value={tab} onChange={setTab} />

      {tab === 'Overview' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
              <Card title="Revenue, costs and profit" action={<LegendRow items={[['Revenue', C.blue], ['Total costs', C.amber], ['Net profit', C.emerald]]} />}>
                <Chart h={300}>
                  <ComposedChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                    <Bar dataKey="revenue" name="Revenue" fill={C.blue} radius={[4, 4, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="costs" name="Total costs" fill={C.amber} radius={[4, 4, 0, 0]} maxBarSize={26} />
                    <Line dataKey="net" name="Net profit" type="monotone" stroke={C.emerald} strokeWidth={2.5} dot={{ r: 3 }} />
                  </ComposedChart>
                </Chart>
              </Card>
            </div>
            <Card title="Profitability">
              <div className="grid grid-cols-2 gap-2">
                <Gauge value={pct(T.gross, T.revenue)} max={60} label="Gross margin" color={C.blue} />
                <Gauge value={pct(T.net, T.revenue)} max={30} label="Net margin" color={C.emerald} />
              </div>
              <p className="text-xs font-semibold text-ink-500 uppercase tracking-wider mt-5 mb-2">Where each ₹100 of sales goes</p>
              <SplitBar parts={[{ name: 'Goods sold', value: T.cogs, color: C.amber }, { name: 'Running costs', value: T.opex, color: C.rose }, { name: 'Profit', value: T.net, color: C.emerald }]} />
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title={`Profit bridge · ${period.toLowerCase()}`} action={<span className="text-xs text-ink-500">from sales to profit</span>}>
              <Chart>
                <BarChart data={waterfall} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="name" {...axisProps} interval={0} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip fmt={(v, p) => inr(p.payload.real)} />} cursor={false} />
                  <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
                  <Bar dataKey="value" name="Amount" stackId="w" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {waterfall.map((w) => <Cell key={w.name} fill={w.color} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
            <Card title="Expense breakdown" action={<span className="text-xs text-ink-500">current expense list</span>}>
              <Donut data={expRows} centerValue={compact(totalExp)} centerLabel="Total" />
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Cash flow" action={<LegendRow items={[['Cash in', C.emerald], ['Cash out', C.rose], ['Closing balance', C.blue]]} />}>
              <Chart>
                <ComposedChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="inflow" name="Cash in" fill={C.emerald} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="outflow" name="Cash out" fill={C.rose} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Line dataKey="balance" name="Closing balance" type="monotone" stroke={C.blue} strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </Chart>
            </Card>
            <Card title="GST position" action={<LegendRow items={[['Collected on sales', C.violet], ['Credit on purchases', C.cyan], ['Payable', C.rose]]} />}>
              <Chart>
                <ComposedChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="gstOut" name="Collected on sales" fill={C.violet} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="gstIn" name="Credit on purchases" fill={C.cyan} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Line dataKey="gstPay" name="Payable" type="monotone" stroke={C.rose} strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </Chart>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Money owed to you" action={<span className="text-xs text-ink-500">customer invoices</span>}>
              <Donut data={invByStatus} centerValue={compact(receivables)} centerLabel="Outstanding" />
            </Card>
            <Card title="Money you owe suppliers" action={<span className="text-xs text-ink-500">open purchase orders · {inr(openPOs.reduce((s, p) => s + p.amount, 0))}</span>}>
              <Chart h={200}>
                <BarChart data={payByStatus} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} tickFormatter={compact} /><YAxis type="category" dataKey="name" {...axisProps} width={70} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="value" name="Amount" radius={[0, 4, 4, 0]} maxBarSize={26}>
                    {payByStatus.map((p, i) => <Cell key={p.name} fill={[C.amber, C.blue, C.violet][i]} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
          </div>
        </>
      )}

      {tab === 'Profit & Loss' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Margin trend" action={<LegendRow items={[['Gross margin %', C.blue], ['Net margin %', C.emerald]]} />}>
              <Chart>
                <LineChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={(v) => `${v}%`} width={44} domain={[0, 'auto']} />
                  <Tooltip content={<ChartTip fmt={(v) => `${v}%`} />} />
                  <Line dataKey="gm" name="Gross margin" type="monotone" stroke={C.blue} strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line dataKey="nm" name="Net margin" type="monotone" stroke={C.emerald} strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </Chart>
            </Card>
            <Card title="Net profit by month">
              <Chart>
                <BarChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="net" name="Net profit" radius={[4, 4, 0, 0]} maxBarSize={32}>
                    {trend.map((r) => <Cell key={r.m} fill={r.net >= 0 ? C.emerald : C.rose} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
          </div>
          <Card title="Profit and loss statement" flush>
            <DataTable headers={['Month', 'Revenue', 'Cost of goods', 'Gross profit', 'Expenses', 'Net profit', 'Net margin']}
              rows={[...trend].reverse().map((r) => [r.m, inr(r.revenue), inr(r.cogs), inr(r.gross), inr(r.opex),
                <b key="n" className={r.net >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{inr(r.net)}</b>, `${r.nm}%`])} />
          </Card>
        </>
      )}

      {tab === 'Expenses' && (
        <>
          <KpiGrid cols={4}>
            <StatCard label="This month" value={inr(totalExp)} note={`${pct(totalExp, totalBudget)}% of budget`} icon={Wallet} tone="rose" />
            <StatCard label="Monthly budget" value={inr(totalBudget)} note={totalExp > totalBudget ? `${inr(totalExp - totalBudget)} over` : `${inr(totalBudget - totalExp)} left`} icon={Percent} tone={totalExp > totalBudget ? 'rose' : 'emerald'} />
            <StatCard label="Biggest cost" value={topCat?.name || '-'} note={topCat ? `${inr(topCat.value)} · ${pct(topCat.value, totalExp)}%` : ''} icon={CircleDollarSign} tone="amber" />
            <StatCard label="12-month average" value={inr(Math.round(monthly.reduce((s, r) => s + r.opex, 0) / 12))} note="per month" icon={TrendingUp} tone="blue" />
          </KpiGrid>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Budget vs actual" action={<LegendRow items={[['Budget', C.slate], ['Actual', C.blue]]} />}>
              <Chart>
                <BarChart data={budgetRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="name" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="budget" name="Budget" fill={C.slate} radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="actual" name="Actual" radius={[4, 4, 0, 0]} maxBarSize={24}>
                    {budgetRows.map((r) => <Cell key={r.name} fill={r.actual > r.budget ? C.rose : C.blue} />)}
                  </Bar>
                </BarChart>
              </Chart>
              <p className="text-xs text-ink-500 mt-2">Red bars are over budget.</p>
            </Card>
            <Card title="Where the money goes"><Donut data={expRows} centerValue={compact(totalExp)} centerLabel="Total" /></Card>
          </div>
          <Card title="Expenses over time" action={<LegendRow items={EXPENSE_CATS.map((c) => [c, CAT_COLOR[c]])} />}>
            <Chart>
              <BarChart data={trend.map((r) => ({ m: r.m, ...r.cats }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                {EXPENSE_CATS.map((c, i) => <Bar key={c} dataKey={c} name={c} stackId="e" fill={CAT_COLOR[c]} radius={i === EXPENSE_CATS.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={40} />)}
              </BarChart>
            </Chart>
          </Card>
          <Card title="Expenses" flush action={<Btn variant="primary" onClick={() => setModal(true)}><Plus className="w-4 h-4" /> Add Expense</Btn>}>
            <DataTable headers={['Expense', 'Date', 'Category', 'Amount']} rows={expenses.map((e) => [e.name, e.date, e.category, inr(e.amount)])} />
          </Card>
        </>
      )}

      {tab === 'Invoices' && (
        <>
          <KpiGrid cols={4}>
            <StatCard label="Outstanding" value={inr(receivables)} note={`${invoices.filter((i) => i.status !== 'Paid').length} invoices`} icon={Receipt} tone="amber" />
            <StatCard label="Overdue" value={inr(invoices.filter((i) => i.status === 'Overdue').reduce((s, i) => s + i.amount, 0))} note={`${overdueCount} invoice(s)`} icon={Wallet} tone="rose" />
            <StatCard label="Collected" value={inr(invoices.filter((i) => i.status === 'Paid').reduce((s, i) => s + i.amount, 0))} icon={TrendingUp} tone="emerald" />
            <StatCard label="Collection rate" value={`${pct(invoices.filter((i) => i.status === 'Paid').reduce((s, i) => s + i.amount, 0), invoices.reduce((s, i) => s + i.amount, 0))}%`} note="of billed amount" icon={Percent} tone="blue" />
          </KpiGrid>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Invoices by status"><Donut data={invByStatus} centerValue={compact(invoices.reduce((s, i) => s + i.amount, 0))} centerLabel="Billed" /></Card>
            <Card title="How old is the unpaid money?" action={<span className="text-xs text-ink-500">as of 31 Oct 2026</span>}>
              <Chart h={200}>
                <BarChart data={aging} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="name" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="value" name="Unpaid" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {aging.map((a, i) => <Cell key={a.name} fill={[C.amber, C.amber, C.rose, C.rose][i]} />)}
                  </Bar>
                </BarChart>
              </Chart>
            </Card>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card title="Billed vs collected" action={<LegendRow items={[['Billed', C.blue], ['Collected', C.emerald]]} />}>
              <Chart>
                <AreaChart data={COLLECTIONS} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="m" {...axisProps} /><YAxis {...axisProps} tickFormatter={compact} width={56} />
                  <Tooltip content={<ChartTip />} />
                  <Area dataKey="billed" name="Billed" type="monotone" stroke={C.blue} fill={C.blue} fillOpacity={0.12} strokeWidth={2.5} />
                  <Area dataKey="collected" name="Collected" type="monotone" stroke={C.emerald} fill={C.emerald} fillOpacity={0.12} strokeWidth={2.5} />
                </AreaChart>
              </Chart>
            </Card>
            <Card title="By customer" action={<LegendRow items={[['Paid', C.emerald], ['Due', C.amber], ['Overdue', C.rose]]} />}>
              <Chart>
                <BarChart data={byCustomer} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} horizontal={false} vertical />
                  <XAxis type="number" {...axisProps} tickFormatter={compact} /><YAxis type="category" dataKey="name" {...axisProps} width={110} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#eeecf8' }} />
                  <Bar dataKey="Paid" stackId="c" fill={C.emerald} maxBarSize={24} />
                  <Bar dataKey="Due" stackId="c" fill={C.amber} maxBarSize={24} />
                  <Bar dataKey="Overdue" stackId="c" fill={C.rose} radius={[0, 4, 4, 0]} maxBarSize={24} />
                </BarChart>
              </Chart>
            </Card>
          </div>
          <Card title="Customer Invoices" flush>
            <DataTable headers={['Invoice', 'Customer', 'Date', 'Amount', 'Status', 'Actions']}
              rows={invoices.map((i) => [
                i.id, i.customer, i.date, <b key="a" className="text-ink-900">{inr(i.amount)}</b>, <Tag key="s">{i.status}</Tag>,
                <span key="x" className="text-xs text-ink-400">Payment not connected</span>,
              ])} />
          </Card>
        </>
      )}

      {modal && <FormModal title="Add Expense" fields={EXPENSE_FIELDS} initial={{ date: new Date().toISOString().slice(0, 10) }}
        submitLabel="Add expense" onClose={() => setModal(false)} onSubmit={(v) => { onAddExpense(v); setModal(false); }} />}
    </div>
  );
}
