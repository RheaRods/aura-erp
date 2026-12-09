import React, { useEffect, useMemo, useState } from 'react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Drawer, Field, Button, ErrorNote, Notice, inputClass } from './ui';
import { todayISO, REPLY_HOURS, PRIORITY_LABELS } from '../utils/format';

const EMPTY = {
  request_type: 'reorder', product_id: '', product_name: '', category: '', brand: '', unit_of_measure: '',
  quantity: '', priority: 'medium', required_date: '', reason: '', location: '',
};
const TYPES = [
  ['reorder', 'Reorder', 'A product we already stock'],
  ['new_item', 'New item', 'A product we have never stocked'],
];
const UNITS = ['pcs', 'pack', 'bag', 'bottle', 'jar', 'box', 'kg', 'litre'];

/** Forecast row -> form values. Everything stays editable except the type and the link to the forecast row. */
const fromForecast = f => ({
  ...EMPTY,
  request_type: f.request_type,
  product_id: f.product_id ?? '',
  product_name: f.request_type === 'new_item' ? f.product_name || '' : '',
  category: f.category || '',
  unit_of_measure: f.unit_of_measure || '',
  quantity: f.quantity ?? '',
  priority: f.priority,
  reason: f.reason || '',
});

/**
 * Create a request.
 *  - reorder:  product from item_master (dropdown, never free text)
 *  - new item: never stocked, so described by name, category, brand and unit
 * `prefill` is an optional row from the "From forecasting" list, a past order (with supplier_name),
 * or what was missing from an order (with po_number).
 */
export default function CreateRequestDrawer({ open, prefill, onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const products = useApi(opts => procurementApi.listProducts({}, opts), [], { enabled: open });
  const save = useMutation(procurementApi.createRequest);

  useEffect(() => {
    if (open) {
      setForm(prefill ? fromForecast(prefill) : EMPTY);
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const isNew = form.request_type === 'new_item';
  const productList = products.data?.data ?? [];
  const categories = useMemo(() => [...new Set(productList.map(p => p.category).filter(Boolean))].sort(), [productList]);
  const selected = useMemo(() => productList.find(p => String(p.product_id) === String(form.product_id)), [productList, form.product_id]);
  const unit = isNew ? form.unit_of_measure : selected?.unit_of_measure;
  const set = key => e => {
    setForm(f => ({ ...f, [key]: e.target.value }));
    save.clearField(key);
  };
  const err = key => save.fieldErrors[key];

  const submit = async e => {
    e?.preventDefault();
    const created = await save.run({
      request_type: form.request_type,
      ...(isNew
        ? { product_name: form.product_name, category: form.category, brand: form.brand || null, unit_of_measure: form.unit_of_measure }
        : { product_id: form.product_id ? Number(form.product_id) : null }),
      source_recommendation_id: prefill?.source_recommendation_id ?? null,
      source_opportunity_id: prefill?.source_opportunity_id ?? null,
      quantity: form.quantity === '' ? null : Number(form.quantity),
      priority: form.priority,
      required_date: form.required_date,
      reason: form.reason,
      location: form.location || null,
    });
    if (created) onCreated(created);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="New procurement request"
      subtitle="Ask for stock of one product. A manager then picks the top 3 suppliers."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={save.busy} onClick={submit}>Create request</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {save.error && !Object.keys(save.fieldErrors).length && <ErrorNote>{save.error}</ErrorNote>}
        {products.offline && <ErrorNote>Products can't be loaded: the backend isn't connected.</ErrorNote>}

        {prefill?.po_number ? (
          <Notice tone="blue">Order what you still need of <b>{prefill.product_name}</b> ({prefill.po_number}). Check the amount and the date. Next, choose a supplier in Vendor Ranking.</Notice>
        ) : prefill?.supplier_name ? (
          <Notice tone="blue">Order <b>{prefill.product_name}</b> again. Check the amount and the date. Next, pick <b>{prefill.supplier_name}</b> in Vendor Ranking.</Notice>
        ) : prefill ? (
          <Notice tone="blue">From forecasting: <b>{prefill.product_name}</b>. Check the details before creating the request.</Notice>
        ) : (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Request type">
            {TYPES.map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.request_type === value}
                onClick={() => {
                  setForm(x => ({ ...x, request_type: value }));
                  save.reset();
                }}
                className={`text-left px-3 py-2 rounded-2xl border ${form.request_type === value ? 'border-iris-500 bg-iris-50 ring-4 ring-iris-100' : 'border-ink-200'}`}
              >
                <span className="block text-sm font-medium text-ink-900">{label}</span>
                <span className="block text-xs text-ink-500">{hint}</span>
              </button>
            ))}
          </div>
        )}

        {isNew ? (
          <>
            <Field label="Item name" required error={err('product_name')}>
              <input value={form.product_name} onChange={set('product_name')} placeholder="e.g. Nescafe Classic 100g" className={inputClass} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Category" required error={err('category')}>
                <input list="request-categories" value={form.category} onChange={set('category')} className={inputClass} />
                <datalist id="request-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label="Brand" error={err('brand')}>
                <input value={form.brand} onChange={set('brand')} className={inputClass} />
              </Field>
              <Field label="Unit" required error={err('unit_of_measure')}>
                <input list="request-units" value={form.unit_of_measure} onChange={set('unit_of_measure')} className={inputClass} />
                <datalist id="request-units">{UNITS.map(u => <option key={u} value={u} />)}</datalist>
              </Field>
            </div>
          </>
        ) : (
            <Field label="Product" required error={err('product_id')} hint={selected ? `${selected.sku} · ${selected.category || 'Uncategorised'} · reorder level ${selected.reorder_level ?? 'not set'}${selected.selling_price == null ? ' · selling price not set' : ''}` : undefined}>
              <select value={form.product_id} onChange={set('product_id')} className={inputClass} disabled={products.loading}>
                <option value="">{products.loading ? 'Loading products…' : 'Choose a product'}</option>
                {productList.map(p => (
                  <option key={p.product_id} value={p.product_id}>{p.product_name}</option>
                ))}
              </select>
            </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={`Quantity${unit ? ` (${unit})` : ''}`} required error={err('quantity')}>
            <input type="number" min="1" step="any" value={form.quantity} onChange={set('quantity')} className={inputClass} />
          </Field>
          <Field label="Priority" required error={err('priority')} hint="Sets how long a supplier has to reply.">
            <select value={form.priority} onChange={set('priority')} className={inputClass}>
              {['urgent', 'high', 'medium', 'low'].map(p => (
                <option key={p} value={p}>{PRIORITY_LABELS[p]} ({REPLY_HOURS[p]} h)</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Needed by" required error={err('required_date')}>
            <input type="date" min={todayISO()} value={form.required_date} onChange={set('required_date')} className={inputClass} />
          </Field>
          <Field label="Location" error={err('location')}>
            <input value={form.location} onChange={set('location')} placeholder="e.g. Varca store" className={inputClass} />
          </Field>
        </div>

        <Field label="Reason" required error={err('reason')}>
          <textarea rows={3} value={form.reason} onChange={set('reason')} placeholder="e.g. Stock below reorder level before the weekend" className={inputClass} />
        </Field>
      </form>
    </Drawer>
  );
}
