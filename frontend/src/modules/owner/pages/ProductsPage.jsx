import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Page, PageHead, Card, Toolbar, SearchBox, Select, SortableTable, StatusBadge, Avatar, Drawer, Section, Btn } from '../components/ui';
import { BackendOffline, Note, money } from '../components/states';
import { useInventory } from '../hooks/useOwnerData';
import { InventoryHealthCard, QueryState } from '../components/SalesBlocks';
import { STOCK_LABEL, STOCK_TONE } from '../components/live-charts';

// Products & Inventory from GET /api/owner/inventory: the item master with each product's newest stock-ledger balance.
// A product with no stock record is "No stock record" (unknown), never "out of stock".

const PER_PAGE = 50;
// Column key -> the API's `sort` value. The server sorts the whole catalogue, so the table must not re-sort this one page.
const SERVER_SORT = { name: 'name', sku: 'sku', selling_price: 'price', current_stock: 'stock', reorder_level: 'reorder' };
const keepServerOrder = () => 0; // every row compares equal, so the table keeps the order the API sent

const stockBadge = (p) => <StatusBadge tone={STOCK_TONE[p.stock_status] || 'slate'} label={STOCK_LABEL[p.stock_status] || p.stock_status} />;
const stockValue = (p) => (p.current_stock == null ? <span className="text-ink-400" title="No stock-ledger row for this product">No record</span> : p.current_stock);

const COLUMNS = [
  { key: 'name', label: 'Product', value: keepServerOrder, render: (p) => <span className="flex items-center gap-3"><Avatar name={p.name} size="w-9 h-9 text-xs" /><span className="min-w-0 block">{p.name}</span></span> },
  { key: 'sku', label: 'SKU', value: keepServerOrder },
  { key: 'category', label: 'Category', sortable: false, render: (p) => (p.category ? <StatusBadge tone="violet" label={p.category} /> : '—') },
  { key: 'selling_price', label: 'Selling price', align: 'right', value: keepServerOrder, render: (p) => money(p.selling_price) },
  { key: 'reorder_level', label: 'Reorder level', align: 'right', value: keepServerOrder, render: (p) => p.reorder_level ?? '—' },
  { key: 'current_stock', label: 'Current stock', align: 'right', value: keepServerOrder, render: stockValue },
  { key: 'stock_status', label: 'Stock status', sortable: false, render: stockBadge },
];

export default function ProductsPage() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setPage(1); }, [debounced, status, sort]);

  const inv = useInventory({ search: debounced || undefined, stock_status: status || undefined, sort: SERVER_SORT[sort.key], dir: sort.dir, page, per_page: PER_PAGE });
  const rows = inv.data?.data || [];
  const meta = inv.data?.meta;

  return (
    <Page>
      <PageHead title="Products & Inventory" sub="The product catalogue with current stock, read-only." />
      {inv.offline && <BackendOffline />}

      <InventoryHealthCard />

      <Toolbar>
        <SearchBox className="w-full sm:w-72" placeholder="Search product or SKU" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Filter by stock status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All stock levels</option>
          {Object.entries(STOCK_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Toolbar>

      <Card flush>
        {QueryState({ q: inv, what: 'products' }) || (
          <SortableTable columns={COLUMNS} rows={rows} sort={sort} onSort={setSort} onRowClick={setOpen} rowKey={(p) => p.product_id}
            empty={debounced || status ? 'No products match your filters.' : 'There are no active products yet.'} />
        )}
        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-5 py-3 text-sm text-ink-600">
            <span>Page {meta.current_page} of {meta.last_page}</span>
            <span className="flex gap-2">
              <Btn variant="outline" disabled={meta.current_page <= 1} onClick={() => setPage((n) => n - 1)}><ChevronLeft className="h-3.5 w-3.5" /> Previous</Btn>
              <Btn variant="outline" disabled={meta.current_page >= meta.last_page} onClick={() => setPage((n) => n + 1)}>Next <ChevronRight className="h-3.5 w-3.5" /></Btn>
            </span>
          </div>
        )}
      </Card>
      {meta && <Note>{meta.total} active product{meta.total === 1 ? '' : 's'} match{meta.total === 1 ? 'es' : ''}. Stock is the newest stock-ledger balance per product. Click a row for details.</Note>}

      <Drawer open={Boolean(open)} title={open?.name || ''} subtitle={open?.sku} onClose={() => setOpen(null)} width="max-w-md"
        footer={<Btn variant="outline" onClick={() => setOpen(null)}>Close</Btn>}>
        {open && (
          <Section title="Product record">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {[['SKU', open.sku], ['Category', open.category], ['Selling price', money(open.selling_price)], ['Reorder level', open.reorder_level],
                ['Current stock', open.current_stock == null ? 'No stock record' : open.current_stock], ['Stock status', STOCK_LABEL[open.stock_status] || open.stock_status],
                ['Item status', open.status]].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-ink-500">{k}</dt><dd className="font-semibold text-ink-900">{v ?? '—'}</dd></div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-ink-500">Read-only. Product and stock changes are made in the ERP, not in this console.</p>
          </Section>
        )}
      </Drawer>
    </Page>
  );
}
