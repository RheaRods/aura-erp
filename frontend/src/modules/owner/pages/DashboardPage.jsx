import React from 'react';
import { ClipboardCheck, ShoppingCart, FileWarning, Package, AlertTriangle, ArrowRight } from 'lucide-react';
import { Page, PageHead, Card, DarkCard, Kpi, KpiGrid, DataTable, Btn } from '../components/ui';
import { ValueTrend, StatusDonut, SupplierBars } from '../components/live-charts';
import { BackendOffline, money, fmtDateTime, words } from '../components/states';
import { SalesKpis, SalesTrendCard, TopProductsCard, InventoryHealthCard } from '../components/SalesBlocks';
import { lastDays } from '../api/ownerApi';
import { useApprovals, usePurchaseOrders, useInventoryHealth, useAudit, OPEN_PO, PLACED_PO, INVOICE_ATTENTION, sum } from '../hooks/useOwnerData';

const show = (q, f) => (q.loading ? '…' : q.error || !q.data ? '—' : f(q.data));
const Tile = ({ onClick, children }) => <button type="button" onClick={onClick} className="block w-full rounded-3xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-iris-400">{children}</button>;

const SALES_DAYS = 30;

export default function DashboardPage({ user, onNavigate }) {
  const range = React.useMemo(() => lastDays(SALES_DAYS), []);
  const approvals = useApprovals();
  const pos = usePurchaseOrders();
  const health = useInventoryHealth();
  const audit = useAudit({ per_page: 6 });
  const all = [approvals, pos, health, audit];
  const offline = all.every((q) => q.offline);

  const hr = new Date().getHours();
  const greeting = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const first = user?.name ? user.name.split(' ')[0] : '';

  const orders = pos.data?.data || [];
  const open = orders.filter((p) => OPEN_PO.includes(p.status));
  const attention = orders.filter((p) => INVOICE_ATTENTION.includes(p.invoice_status));
  const bySupplier = [...orders.filter((p) => PLACED_PO.includes(p.status)).reduce((m, p) => {
    const k = p.supplier?.name || 'Unknown supplier';
    return m.set(k, (m.get(k) || 0) + (Number(p.total_amount) || 0));
  }, new Map()).entries()].map(([supplier, value]) => ({ supplier, value }));
  const a = approvals.data;
  const items = [];
  if (a?.total) items.push([`${a.total} item${a.total === 1 ? '' : 's'} waiting for your decision`, 'procurement', { tab: 'approvals' }]);
  if (a?.counter_offers?.length) items.push([`${a.counter_offers.length} supplier counter-offer${a.counter_offers.length === 1 ? '' : 's'} to answer`, 'procurement', { tab: 'approvals' }]);
  if (attention.length) items.push([`${attention.length} purchase order${attention.length === 1 ? '' : 's'} with an invoice that needs checking`, 'finance', {}]);

  return (
    <Page>
      <PageHead title={`${greeting}${first ? `, ${first}` : ''}`} sub="Sales, stock, procurement and invoices, straight from the ERP." />
      {offline && <BackendOffline />}

      <SalesKpis range={range} label={`${SALES_DAYS} days`} />

      <KpiGrid cols={4}>
        <Tile onClick={() => onNavigate('procurement', { tab: 'approvals' })}>
          <Kpi label="Waiting for approval" value={show(approvals, (d) => d.total)} icon={ClipboardCheck} tone="amber"
            note={a ? `${a.shortlists.length} shortlist${a.shortlists.length === 1 ? '' : 's'} · ${a.purchase_orders.length} order${a.purchase_orders.length === 1 ? '' : 's'}` : 'Procurement approvals'} />
        </Tile>
        <Tile onClick={() => onNavigate('procurement', { tab: 'orders' })}>
          <Kpi label="Open purchase orders" value={show(pos, () => open.length)} icon={ShoppingCart} tone="blue"
            note={pos.data ? `${money(sum(open, (p) => p.total_amount))} on order` : 'Not yet delivered'} />
        </Tile>
        <Tile onClick={() => onNavigate('finance')}>
          <Kpi label="Invoices to check" value={show(pos, () => attention.length)} icon={FileWarning} tone="rose" note="Purchase orders with a bill mismatch" />
        </Tile>
        <Tile onClick={() => onNavigate('products')}>
          <Kpi label="Low or out of stock" value={show(health, (d) => d.low + d.out)} icon={Package} tone="violet"
            note={health.data ? `of ${health.data.total} active products` : 'Stock levels'} />
        </Tile>
      </KpiGrid>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Ordered value per week" action={<span className="text-xs text-ink-500">last 12 weeks · orders sent to suppliers</span>}>
          {pos.data ? <ValueTrend orders={orders} /> : <p className="py-10 text-center text-sm text-ink-500">{pos.loading ? 'Loading…' : 'Available once the backend is connected.'}</p>}
        </Card>
        <Card title="Purchase orders by status" action={<span className="text-xs text-ink-500">latest {orders.length}</span>}>
          {pos.data ? <StatusDonut orders={orders} stack /> : <p className="py-10 text-center text-sm text-ink-500">{pos.loading ? 'Loading…' : 'Not available yet.'}</p>}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <SalesTrendCard className="lg:col-span-2" range={range} interval="day" />
        <InventoryHealthCard />
      </div>
      <TopProductsCard range={range} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <DarkCard title="Needs your attention">
          {items.length === 0 ? (
            <p className="rounded-2xl bg-white/[0.06] px-4 py-6 text-center text-sm text-ink-300">
              {all.some((q) => q.loading) ? 'Checking…' : offline ? 'Backend not connected.' : 'Nothing needs your attention right now.'}
            </p>
          ) : (
            <div className="space-y-2">
              {items.map(([text, page, params]) => (
                <div key={text} className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.06] px-4 py-3">
                  <span className="flex min-w-0 items-center gap-3 text-sm text-ink-100">
                    <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-xl bg-white/10"><AlertTriangle className="h-4 w-4 text-amber-300" /></span>
                    <span className="min-w-0">{text}</span>
                  </span>
                  <Btn variant="glass" onClick={() => onNavigate(page, params)}>Review</Btn>
                </div>
              ))}
            </div>
          )}
        </DarkCard>

        <Card title="Top suppliers by ordered value" action={<Btn onClick={() => onNavigate('reports')}>Report <ArrowRight className="h-3 w-3" /></Btn>}>
          {pos.data ? <SupplierBars rows={bySupplier} /> : <p className="py-10 text-center text-sm text-ink-500">{pos.loading ? 'Loading…' : 'Not available until the backend is connected.'}</p>}
        </Card>
      </div>

      <Card title="Recent activity" action={<Btn onClick={() => onNavigate('audit')}>View all <ArrowRight className="h-3 w-3" /></Btn>} flush>
        {audit.loading ? <p className="px-6 py-8 text-center text-sm text-ink-500">Loading…</p>
          : !audit.data ? <p className="px-6 py-8 text-center text-sm text-ink-500">Activity appears here once the backend is connected.</p>
          : <DataTable headers={['Activity', 'By', 'When']} empty="No activity recorded yet."
              rows={audit.data.data.map((r) => [`${words(r.action)} · ${words(r.entity_type)}`, r.user_name || 'System', fmtDateTime(r.created_at)])} />}
        <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">Procurement activity only. Other modules' activity is not exposed to this console yet.</p>
      </Card>
    </Page>
  );
}
