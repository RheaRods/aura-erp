import React, { useMemo, useState } from 'react';
import { Download, ShoppingCart, Building2, Wallet, Calculator } from 'lucide-react';
import { Page, PageHead, Card, Kpi, KpiGrid, Pills, SortableTable, Btn, StatusPill } from '../components/ui';
import { BackendOffline, Note, money, words } from '../components/states';
import { usePurchaseOrders, useTopProducts, PLACED_PO, sum } from '../hooks/useOwnerData';
import { SalesKpis, SalesTrendCard, TopProductsCard, CategoryCard, intervalFor } from '../components/SalesBlocks';
import { lastDays } from '../api/ownerApi';
import { downloadCsv } from '../utils/csv';
import { ValueTrend, SupplierBars, StatusDonut } from '../components/live-charts';

const RANGES = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['all', 'All']];
const dateOf = (p) => new Date(p.order_date || p.created_at);
const SALES_RANGES = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months']];

export default function ReportsPage() {
  const pos = usePurchaseOrders();
  const [range, setRange] = useState('90');
  const [salesDays, setSalesDays] = useState('30');
  const salesRange = useMemo(() => lastDays(Number(salesDays)), [salesDays]);
  const salesLabel = SALES_RANGES.find(([k]) => k === salesDays)[1].toLowerCase();
  const [topSort, setTopSort] = useState({ key: 'revenue', dir: 'desc' });
  const topAll = useTopProducts(salesRange, 50);
  const [sort, setSort] = useState({ key: 'value', dir: 'desc' });
  const [sortStatus, setSortStatus] = useState({ key: 'count', dir: 'desc' });

  const orders = useMemo(() => {
    const all = pos.data?.data || [];
    if (range === 'all') return all;
    const from = Date.now() - Number(range) * 864e5;
    return all.filter((p) => dateOf(p).getTime() >= from);
  }, [pos.data, range]);
  const placed = orders.filter((p) => PLACED_PO.includes(p.status));
  const value = sum(placed, (p) => p.total_amount);

  const bySupplier = useMemo(() => {
    const m = new Map();
    placed.forEach((p) => {
      const k = p.supplier?.name || 'Unknown supplier';
      const r = m.get(k) || { supplier: k, count: 0, value: 0 };
      r.count += 1; r.value += Number(p.total_amount) || 0; m.set(k, r);
    });
    return [...m.values()].map((r) => ({ ...r, avg: r.value / r.count }));
  }, [placed]);
  const byStatus = useMemo(() => {
    const m = new Map();
    orders.forEach((p) => { const r = m.get(p.status) || { status: p.status, count: 0, value: 0 }; r.count += 1; r.value += Number(p.total_amount) || 0; m.set(p.status, r); });
    return [...m.values()];
  }, [orders]);

  const supplierCols = [
    { key: 'supplier', label: 'Supplier' },
    { key: 'count', label: 'Orders', align: 'right' },
    { key: 'value', label: 'Ordered value', align: 'right', render: (r) => money(r.value) },
    { key: 'avg', label: 'Average order', align: 'right', render: (r) => money(r.avg) },
  ];
  const statusCols = [
    { key: 'status', label: 'Status', value: (r) => words(r.status), render: (r) => <StatusPill status={r.status} /> },
    { key: 'count', label: 'Orders', align: 'right' },
    { key: 'value', label: 'Value', align: 'right', render: (r) => money(r.value) },
  ];
  const label = RANGES.find(([k]) => k === range)[1];

  return (
    <Page>
      <PageHead title="Sales & Reports" sub="Sales revenue and procurement spend, straight from the ERP." />
      {pos.offline && <BackendOffline />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-ink-900">Sales</h2>
        <Pills label="Sales period" value={salesDays} onChange={setSalesDays} options={SALES_RANGES.map(([value, l]) => ({ value, label: l }))} />
      </div>
      <SalesKpis range={salesRange} label={salesLabel} />
      <SalesTrendCard range={salesRange} interval={intervalFor(Number(salesDays))} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <TopProductsCard range={salesRange} />
        <CategoryCard range={salesRange} />
      </div>
      <Card title="Top products" action={
        <Btn onClick={() => downloadCsv(`top-products-${salesRange.from}-to-${salesRange.to}.csv`, ['Product', 'SKU', 'Category', 'Units', 'Revenue (INR)'],
          (topAll.data?.items || []).map((i) => [i.name, i.sku, i.category ?? '', i.units, Number(i.revenue).toFixed(2)]))} disabled={!topAll.data?.items?.length}>
          <Download className="h-3.5 w-3.5" /> Export CSV</Btn>} flush>
        <SortableTable columns={[
          { key: 'name', label: 'Product' }, { key: 'sku', label: 'SKU' }, { key: 'category', label: 'Category' },
          { key: 'units', label: 'Units', align: 'right' }, { key: 'revenue', label: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
        ]} rows={topAll.data?.items || []} sort={topSort} onSort={setTopSort} rowKey={(r) => r.product_id}
        empty={topAll.loading ? 'Loading…' : topAll.error ? topAll.error : 'No products were sold in this period.'} />
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h2 className="text-xl font-bold text-ink-900">Procurement</h2>
        <Pills label="Date range" value={range} onChange={setRange} options={RANGES.map(([value, l]) => ({ value, label: l }))} />
      </div>

      {pos.loading && !pos.data ? <p className="py-10 text-center text-sm text-ink-500" role="status">Loading purchase orders…</p>
        : pos.error && !pos.offline ? <p role="alert" className="py-10 text-center text-sm text-rose-600">{pos.error}</p>
        : pos.data && (
          <>
            <KpiGrid cols={4}>
              <Kpi label="Orders placed" value={placed.length} icon={ShoppingCart} tone="blue" note={label.toLowerCase()} />
              <Kpi label="Ordered value" value={money(value)} icon={Wallet} tone="violet" note="not cost of goods or profit" />
              <Kpi label="Average order" value={placed.length ? money(value / placed.length) : '—'} icon={Calculator} tone="amber" note="ordered value ÷ orders placed" />
              <Kpi label="Suppliers used" value={bySupplier.length} icon={Building2} tone="emerald" note={label.toLowerCase()} />
            </KpiGrid>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <Card className="lg:col-span-2" title={range === '30' || range === '90' ? 'Ordered value per week' : 'Ordered value per month'} action={<span className="text-xs text-ink-500">{label.toLowerCase()}</span>}>
                <ValueTrend orders={orders} grain={range === '30' || range === '90' ? 'week' : 'month'} n={range === '30' ? 5 : range === '90' ? 13 : 12} />
              </Card>
              <Card title="Orders by status"><StatusDonut orders={orders} stack /></Card>
            </div>
            <Card title="Top suppliers by ordered value"><SupplierBars rows={bySupplier} limit={8} /></Card>

            <Card title="Ordered value by supplier" action={
              <Btn onClick={() => downloadCsv(`ordered-value-by-supplier-${range}.csv`, ['Supplier', 'Orders', 'Ordered value (INR)', 'Average order (INR)'],
                [...bySupplier].sort((a, b) => b.value - a.value).map((r) => [r.supplier, r.count, r.value.toFixed(2), r.avg.toFixed(2)]))} disabled={!bySupplier.length}>
                <Download className="h-3.5 w-3.5" /> Export CSV</Btn>} flush>
              <SortableTable columns={supplierCols} rows={bySupplier} sort={sort} onSort={setSort} rowKey={(r) => r.supplier} empty="No orders were placed with suppliers in this period." />
            </Card>

            <Card title="All purchase orders by status" flush>
              <SortableTable columns={statusCols} rows={byStatus} sort={sortStatus} onSort={setSortStatus} rowKey={(r) => r.status} empty="No purchase orders in this period." />
            </Card>
            <Note>"Ordered value" counts orders sent to a supplier or later (sent, confirmed, on the way, delivered, closed); drafts, pending, declined and cancelled orders are excluded. Based on the latest {pos.data.data.length} purchase orders{pos.data.meta?.total > pos.data.data.length ? ` of ${pos.data.meta.total}` : ''}; dated by order date.</Note>
          </>
        )}
    </Page>
  );
}
