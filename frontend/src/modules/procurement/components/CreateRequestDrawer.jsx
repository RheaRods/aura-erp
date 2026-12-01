import React, { useEffect, useMemo, useState } from 'react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Drawer, Field, Button, ErrorNote, inputClass } from './ui';
import { todayISO } from '../utils/format';

const EMPTY = { product_id: '', quantity: '', priority: 'medium', required_date: '', reason: '', location: '' };

/** Manual reorder request. Product comes from item_master (dropdown, never free text). */
export default function CreateRequestDrawer({ open, onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const products = useApi(opts => procurementApi.listProducts({}, opts), [], { enabled: open });
  const save = useMutation(procurementApi.createRequest);

  useEffect(() => {
    if (open) {
      setForm(EMPTY);
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const productList = products.data?.data ?? [];
  const selected = useMemo(() => productList.find(p => String(p.product_id) === String(form.product_id)), [productList, form.product_id]);
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
  const err = key => save.fieldErrors[key];

  const submit = async e => {
    e?.preventDefault();
    const created = await save.run({
      ...form,
      product_id: form.product_id ? Number(form.product_id) : null,
      quantity: form.quantity === '' ? null : Number(form.quantity),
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

        <Field label="Product" required error={err('product_id')} hint={selected ? `${selected.sku} · ${selected.category || 'Uncategorised'} · reorder level ${selected.reorder_level ?? '—'}` : undefined}>
          <select value={form.product_id} onChange={set('product_id')} className={inputClass} disabled={products.loading}>
            <option value="">{products.loading ? 'Loading products…' : 'Choose a product'}</option>
            {productList.map(p => (
              <option key={p.product_id} value={p.product_id}>{p.product_name}</option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={`Quantity${selected?.unit_of_measure ? ` (${selected.unit_of_measure})` : ''}`} required error={err('quantity')}>
            <input type="number" min="1" step="any" value={form.quantity} onChange={set('quantity')} className={inputClass} />
          </Field>
          <Field label="Priority" required error={err('priority')} hint="Sets how long a supplier has to reply.">
            <select value={form.priority} onChange={set('priority')} className={inputClass}>
              <option value="urgent">Urgent (1 h)</option>
              <option value="high">High (3 h)</option>
              <option value="medium">Normal (3 h)</option>
              <option value="low">Low (6 h)</option>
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
