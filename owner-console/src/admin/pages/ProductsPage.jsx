import React, { useState, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { Page, Card, PageHead, Toolbar, DataTable, Tag, Btn, SearchBox, Select, Tabs, FormModal, StatusBadge, Avatar, inr } from '../ui';
import { stockStatus } from '../data';

const stockCell = (p) => <span className={stockStatus(p) === 'In Stock' ? '' : stockStatus(p) === 'Low Stock' ? 'font-semibold text-amber-600' : 'font-semibold text-rose-600'}>{p.stock}</span>;

export default function ProductsPage({ products, onSaveProduct, onToggleProduct }) {
  const [tab, setTab] = useState('Products');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All categories');
  const [modal, setModal] = useState(null);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category))], [products]);

  const fields = [
    { name: 'name', label: 'Product name' },
    { name: 'sku', label: 'SKU' },
    { name: 'category', label: 'Category', type: 'select', options: categories.length ? categories : ['General'] },
    { name: 'price', label: 'Selling price (₹)', type: 'number' },
    { name: 'stock', label: 'Stock', type: 'number' },
    { name: 'reorder', label: 'Reorder level', type: 'number' },
  ];
  const filtered = products.filter((p) =>
    (p.name + p.sku).toLowerCase().includes(q.toLowerCase()) && (cat === 'All categories' || p.category === cat));
  const nameCell = (p) => <span className="flex items-center gap-3"><Avatar name={p.name} size="w-9 h-9 text-xs" />{p.name}</span>;

  return (
    <Page>
      <PageHead title="Products & Inventory" sub="Product master data and stock visibility.">
        <Btn variant="primary" onClick={() => setModal({})}><Plus className="h-4 w-4" /> Add Product</Btn>
      </PageHead>
      <Tabs list={['Products', 'Inventory']} value={tab} onChange={setTab} />

      {tab === 'Products' ? (
        <>
          <Toolbar>
            <SearchBox className="w-full sm:w-72" placeholder="Search product or SKU" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select aria-label="Filter by category" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option>All categories</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Toolbar>
          <Card flush>
            <DataTable
              headers={['Product', 'SKU', 'Category', 'Price', 'Stock', 'Reorder level', 'Status', 'Actions']}
              empty="No products match your filters."
              rows={filtered.map((p) => [
                nameCell(p), p.sku, <StatusBadge key="c" tone="violet" label={p.category} />, inr(p.price), stockCell(p), p.reorder,
                <Tag key="s">{p.active ? 'Active' : 'Inactive'}</Tag>,
                <span key="a" className="flex gap-2">
                  <Btn onClick={() => setModal({ product: p })}>Edit</Btn>
                  <Btn variant={p.active ? 'danger' : 'default'} onClick={() => onToggleProduct(p.sku)}>{p.active ? 'Deactivate' : 'Activate'}</Btn>
                </span>,
              ])}
            />
          </Card>
        </>
      ) : (
        <Card flush>
          <DataTable headers={['Product', 'Stock', 'Reorder level', 'Status']}
            rows={products.map((p) => [nameCell(p), stockCell(p), p.reorder, <Tag key="s">{stockStatus(p)}</Tag>])} />
        </Card>
      )}

      {modal && (
        <FormModal title={modal.product ? 'Edit Product' : 'Add New Product'} fields={fields} initial={modal.product}
          submitLabel={modal.product ? 'Save changes' : 'Add product'} onClose={() => setModal(null)}
          onSubmit={(v) => { onSaveProduct(v, modal.product?.sku); setModal(null); }} />
      )}
    </Page>
  );
}
