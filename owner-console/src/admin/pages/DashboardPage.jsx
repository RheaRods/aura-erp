import React from 'react';
import { TrendingUp, ShoppingBag, IndianRupee, Warehouse, AlertTriangle, Clock } from 'lucide-react';
import { Page, Card, DarkCard, Kpi, KpiGrid, PageHead, DataTable, Btn, BarChart, HealthBar, DemoChip, Shelf, Split, inr } from '../ui';
import { days7, WEEKDAYS, SALES_TOTAL, REVENUE, topSelling, recentActivity, stockStatus } from '../data';

export default function DashboardPage({ products, pos, invoices, onNavigate }) {
  const total = products.length || 1;
  const count = (s) => products.filter((p) => stockStatus(p) === s).length;
  const [inStock, low, out] = [count('In Stock'), count('Low Stock'), count('Out of Stock')];
  const plural = (n) => `${n} ${n === 1 ? 'product' : 'products'}`;
  const pct = (n) => Math.round((n / total) * 100);
  const inventoryValue = products.reduce((s, p) => s + Math.round(p.stock * p.price * 0.8), 0);
  const poCount = (s) => pos.filter((p) => p.status === s).length;
  const pendingPOs = poCount('Pending');
  const overdue = invoices.filter((i) => i.status === 'Overdue').length;

  const now = new Date();
  const hr = now.getHours();
  const greeting = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const time = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

  const alerts = [
    [`${low + out} products at or below reorder level`, 'products'],
    [`${pendingPOs} purchase order(s) pending approval`, 'procurement'],
    [`${overdue} invoice(s) overdue`, 'finance'],
    ['Payment gateway health check slow (system notice)', 'dashboard'],
  ];
  // The only daily series in the demo data is the 7-day sales shape; revenue reuses it, scaled.
  const revenueSpark = days7.map((v) => Math.round((v * REVENUE) / SALES_TOTAL));

  return (
    <Page>
      <PageHead title={`${greeting}, Rohan`} sub="Here's how Aura Mart is doing across sales, stock and procurement.">
        <span className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-ink-600">Last updated: Today at {time}</span>
      </PageHead>

      <KpiGrid cols={3}>
        <Kpi label="Total Sales" value={inr(SALES_TOTAL)} delta={8.2} note="vs last week" icon={TrendingUp} tone="emerald" spark={days7} />
        <Kpi label="Total Orders" value="427" delta={4.1} note="vs last week" icon={ShoppingBag} tone="blue" spark={days7} />
        <Kpi label="Revenue" value={inr(REVENUE)} delta={6.7} note="vs last week" icon={IndianRupee} tone="violet" spark={revenueSpark} />
        <Kpi label="Inventory Value" value={inr(inventoryValue)} note="Valued at cost" icon={Warehouse} tone="blue">
          <Split parts={[
            { label: 'Healthy', value: inStock, className: 'bg-emerald-400' },
            { label: 'Low', value: low, className: 'bg-amber-400' },
            { label: 'Out', value: out, className: 'bg-rose-400' },
          ]} />
        </Kpi>
        <Kpi label="Low Stock Items" value={low + out} note={`${out} out of stock`} icon={AlertTriangle} tone="rose"><Shelf waiting={low + out} /></Kpi>
        <Kpi label="Pending Procurement" value={pendingPOs} note="Awaiting approval" icon={Clock} tone="amber">
          <Split parts={[
            { label: 'Pending', value: poCount('Pending'), className: 'bg-amber-400' },
            { label: 'Approved', value: poCount('Approved'), className: 'bg-iris-500' },
            { label: 'Ordered', value: poCount('Ordered'), className: 'bg-iris-300' },
            { label: 'Received', value: poCount('Received'), className: 'bg-emerald-400' },
          ]} />
        </Kpi>
      </KpiGrid>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Sales Overview (Last 7 Days)" action={<DemoChip />}>
          <BarChart a={days7} labels={WEEKDAYS} />
        </Card>
        <Card title="Inventory Health" action={<span className="text-xs text-ink-500">by stock level</span>}>
          <div className="space-y-5 pt-2">
            <HealthBar label="Healthy stock" count={plural(inStock)} pct={pct(inStock)} color="bg-emerald-400" />
            <HealthBar label="Low stock" count={plural(low)} pct={pct(low)} color="bg-amber-400" />
            <HealthBar label="Out of stock" count={plural(out)} pct={pct(out)} color="bg-rose-400" />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DarkCard title="Needs your attention">
          <div className="space-y-2">
            {alerts.map(([text, page]) => (
              <div key={text} className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.06] px-4 py-3">
                <span className="flex min-w-0 items-center gap-3 text-sm text-ink-100">
                  <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-xl bg-white/10"><AlertTriangle className="h-4 w-4 text-amber-300" /></span>
                  <span className="min-w-0">{text}</span>
                </span>
                <Btn variant="glass" onClick={() => onNavigate(page)}>Review</Btn>
              </div>
            ))}
          </div>
        </DarkCard>
        <Card title="Top Selling Products" flush>
          <DataTable headers={['Product', 'Units', 'Sales']} rows={topSelling} />
        </Card>
      </div>

      <Card title="Recent Activity" flush>
        <DataTable headers={['Activity', 'By', 'When']} rows={recentActivity} />
      </Card>
    </Page>
  );
}
