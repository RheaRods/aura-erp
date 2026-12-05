import React, { useMemo, useState } from 'react';
import '@fontsource-variable/urbanist';
import '@/modules/procurement/procurement.css';
import { TabSwitch } from '@/components/ui/TabSwitch';
import { AlertTriangle, Boxes, PackagePlus, PackageX, Search } from 'lucide-react';
import { Button, Drawer, ErrorNote, Field, Section, StatusBadge, inputClass } from '@/modules/procurement/components/ui';
import {
  Bars, Board, PageHead, PanelButton, PanelFoot, PanelHead, Split, StatCard, StatRow, Tiles,
} from '@/modules/procurement/components/board';
import { inr, num, shortDate } from '@/modules/procurement/utils/format';

/*
 * Inventory. Every product comes from item_master in the shared database, with
 * its stock added up from the batches that are still usable.
 *
 * Adding a product saves it, and writes the matching stock_ledger row, so the
 * two stock tables never drift apart.
 */

const TONE = { 'In Stock': 'green', 'Low Stock': 'amber', 'Out of Stock': 'red' };
const EMPTY = { sku: '', product: '', category: '', brand: '', sellingPrice: '', expiry: '', available: '', reorderLevel: 10, unitCost: '' };

export function Inventory({ inventoryData = [], onAddItem, loading = false, error = null, onRetry }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);

  const categories = useMemo(
    () => [...new Set(inventoryData.map((i) => i.category).filter(Boolean))].sort(),
    [inventoryData],
  );

  const rows = inventoryData.filter((i) => {
    const q = query.trim().toLowerCase();
    const hit = !q || (i.product || '').toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q);
    return hit && (!category || i.category === category);
  });

  const countIn = (s) => inventoryData.filter((i) => i.status === s).length;
  const countCat = (c) => inventoryData.filter((i) => !c || i.category === c).length;
  const stockValue = inventoryData.reduce((sum, i) => sum + (Number(i.unitCost) || 0) * (Number(i.available) || 0), 0);
  const needsAttention = countIn('Low Stock') + countIn('Out of Stock');

  const save = async (e) => {
    e.preventDefault();
    if (!form.sku.trim() || !form.product.trim()) return setFormError('A product needs a SKU and a name.');
    if (!form.category) return setFormError('Pick a category.');
    if (Number(form.sellingPrice) <= 0) return setFormError('Give a selling price.');

    setBusy(true); setFormError(null);
    const saved = await onAddItem({
      sku: form.sku.trim(),
      product_name: form.product.trim(),
      category: form.category,
      brand: form.brand.trim() || null,
      selling_price: Number(form.sellingPrice),
      reorder_level: Number(form.reorderLevel) || 0,
      initial_stock: Number(form.available) || 0,
      unit_cost: Number(form.unitCost) || 0,
      ...(form.expiry ? { expiry_date: form.expiry } : {}),
    });
    setBusy(false);
    if (!saved) return setFormError('That did not save. The message above the page says why.');
    setAdding(false);
    setForm({ ...EMPTY, category: categories[0] || '' });
  };

  const panel = (item) => {
    const low = item.status !== 'In Stock';
    return (
      <>
        <PanelHead
          over={<span className="font-semibold">{item.sku}</span>}
          badges={<StatusBadge dark label={item.status} />}
          title={item.product}
        />
        <Tiles items={[
          ['On the shelf', num(item.available)],
          ['Reorder at', num(item.reorderLevel)],
          ['Sells for', item.sellingPrice != null ? inr(item.sellingPrice) : '—'],
          ['Costs you', item.unitCost != null ? inr(item.unitCost) : '—'],
        ]} />
        <p className="mt-4 text-[15px] text-white/90">
          {item.brand ? `${item.brand} · ` : ''}{item.category || 'No category'}
          {item.nextExpiry ? ` · oldest batch expires ${shortDate(item.nextExpiry)}` : ' · no expiry recorded'}
        </p>
        <PanelFoot text={
          item.status === 'Out of Stock' ? 'Next: none left. Order it before someone asks for it.'
          : item.status === 'Low Stock' ? `Next: below the reorder level of ${num(item.reorderLevel)}. Worth ordering.`
          : 'Nothing to do. Stock is above the reorder level.'
        }>
          {low && <PanelButton ghost onClick={() => setAdding(true)}>Add a product</PanelButton>}
        </PanelFoot>
      </>
    );
  };

  return (
    <div className="procurement -mx-2 md:-mx-4 -my-1 md:-my-4 rounded-[32px] bg-page p-3 sm:p-5 md:p-6">
      <PageHead
        title="Inventory"
        subtitle="What is on the shelves right now, product by product."
        actions={
          <>
            <label className="relative">
              <span className="sr-only">Search products</span>
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-500" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or SKU"
                className={`${inputClass} pl-10 w-full sm:w-64`}
              />
            </label>
            <Button variant="primary" className="px-5 py-3" onClick={() => { setForm({ ...EMPTY, category: categories[0] || '' }); setFormError(null); setAdding(true); }}>
              <PackagePlus className="w-4 h-4" /> Add product
            </Button>
          </>
        }
      />

      {error && <div className="mb-4"><ErrorNote>{error} {onRetry && <button type="button" onClick={onRetry} className="font-semibold underline">Try again</button>}</ErrorNote></div>}

      <StatRow>
        <StatCard label="Products" icon={Boxes} value={inventoryData.length} unit="in the list"
                  note={categories.length ? `${categories.length} categories` : 'no categories yet'}>
          <Split parts={[
            { label: 'In stock', value: countIn('In Stock'), className: 'bg-iris-500' },
            { label: 'Low', value: countIn('Low Stock'), className: 'bg-amber-400' },
            { label: 'Out', value: countIn('Out of Stock'), className: 'bg-rose-400' },
          ]} />
        </StatCard>

        <StatCard label="Need ordering" icon={AlertTriangle} tone={needsAttention ? 'amber' : 'green'}
                  value={needsAttention} unit={needsAttention === 1 ? 'product' : 'products'}
                  note={needsAttention ? 'at or below the reorder level' : 'everything is above its reorder level'} />

        <StatCard label="None left" icon={PackageX} tone={countIn('Out of Stock') ? 'red' : 'green'}
                  value={countIn('Out of Stock')} unit="products"
                  note={countIn('Out of Stock') ? 'nothing on the shelf' : 'nothing has run out'} />

        <StatCard label="Stock value" icon={Boxes} value={inr(Math.round(stockValue))}
                  note="what the shelves cost you">
          {categories.length > 0 && (
            <Bars items={categories.slice(0, 6).map((c) => ({ label: c.slice(0, 2), value: countCat(c), title: `${c}: ${countCat(c)}` }))} />
          )}
        </StatCard>
      </StatRow>

      <Board
        title={query ? `Matching “${query}”` : 'Every product'}
        filters={
          <TabSwitch
            className="capitalize"
            label="Filter by category"
            value={category}
            onChange={setCategory}
            tabs={['', ...categories].map((c) => ({ value: c, label: c || 'All', count: countCat(c) }))}
          />
        }
        list={{ loading, error: null, offline: false }}
        rows={rows}
        rowKey={(i) => i.id}
        onOpen={() => {}}
        emptyTitle={query || category ? 'Nothing matches' : 'No products yet'}
        emptyText={query || category ? 'Try another search or category.' : 'Add your first product to see it here.'}
        row={(i) => ({
          name: i.product,
          sub: `${i.sku}${i.brand ? ` · ${i.brand}` : ''}`,
          value: num(i.available),
          badge: <StatusBadge dark tone={TONE[i.status]} label={i.status} />,
        })}
        detail={panel}
      />

      <Drawer
        open={adding}
        title="Add a product"
        subtitle="It is saved to the shared product list, and its opening stock is recorded in the ledger."
        onClose={() => setAdding(false)}
        footer={
          <>
            <Button onClick={() => setAdding(false)}>Cancel</Button>
            <Button variant="primary" busy={busy} onClick={save}>Save product</Button>
          </>
        }
      >
        <form onSubmit={save}>
          <Section title="What it is">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="SKU" required hint="Your own code for it, e.g. BB-061">
                <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={inputClass} autoFocus />
              </Field>
              <Field label="Product name" required>
                <input value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Category" required>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
                  <option value="">Choose one</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Brand" hint="Leave empty if it has none.">
                <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className={inputClass} />
              </Field>
            </div>
          </Section>

          <Section title="Money">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Selling price (₹)" required>
                <input type="number" min="0" step="0.01" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} className={inputClass} />
              </Field>
              <Field label="What it costs you (₹)" hint="Leave empty if you don't know yet.">
                <input type="number" min="0" step="0.01" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} className={inputClass} />
              </Field>
            </div>
          </Section>

          <Section title="Stock">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="How many you have now" hint="0 is fine: stock usually arrives later.">
                <input type="number" min="0" value={form.available} onChange={(e) => setForm({ ...form, available: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Tell me when it drops below" hint="Your reorder level.">
                <input type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Expiry date" hint="Only if this batch expires.">
                <input type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} className={inputClass} />
              </Field>
            </div>
            {formError && <p className="text-sm text-rose-600 mt-3">{formError}</p>}
          </Section>
        </form>
      </Drawer>
    </div>
  );
}

export default Inventory;
