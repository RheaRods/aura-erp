import React, { useEffect, useState } from 'react';
import procurementApi from '../api/procurementApi';
import { useMutation } from '../hooks/useApi';
import { Button, Drawer, ErrorNote, Field, Section, inputClass } from './ui';

const EMPTY = { name: '', phone: '', email: '', city: '', address: '' };

/** Type in a new supplier (saved as one of the store's own), or correct the details of `supplier`. */
export default function SupplierFormDrawer({ open, supplier, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const save = useMutation(data => (supplier ? procurementApi.updateSupplier(supplier.supplier_id, data) : procurementApi.createSupplier(data)));

  useEffect(() => {
    if (!open) return;
    setForm(supplier ? Object.fromEntries(Object.keys(EMPTY).map(k => [k, supplier[k] ?? ''])) : EMPTY);
    save.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const field = key => ({
    value: form[key],
    onChange: e => {
      setForm(f => ({ ...f, [key]: e.target.value }));
      save.clearField(key);
      if (key === 'email') save.clearField('phone'); // "a phone number or an email"
    },
    className: inputClass,
  });
  const err = key => save.fieldErrors[key];
  const submit = async e => {
    e?.preventDefault();
    if (save.busy) return;
    const res = await save.run(form);
    if (res) onSaved(res.supplier);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={supplier ? 'Edit supplier' : 'Add new supplier'}
      subtitle={supplier ? supplier.name : 'Someone you buy from, or want to buy from.'}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={save.busy} onClick={submit}>{supplier ? 'Save changes' : 'Save supplier'}</Button></>}
    >
      <form onSubmit={submit}>
        {save.error && !Object.values(save.fieldErrors).some(Boolean) && <div className="mb-3"><ErrorNote>{save.error}</ErrorNote></div>}
        <Section title="Supplier">
          <div className="space-y-4">
            <Field label="Name" required error={err('name')}><input autoFocus maxLength={255} placeholder="e.g. Margao Sweets" {...field('name')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" error={err('city')}><input maxLength={100} placeholder="e.g. Margao" {...field('city')} /></Field>
              <Field label="Address" error={err('address')}><input maxLength={1000} {...field('address')} /></Field>
            </div>
          </div>
        </Section>
        <Section title="How to reach them">
          <p className="-mt-1 mb-3 text-sm text-ink-500">Fill in at least one. Orders are sent by email.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone" error={err('phone')}><input type="tel" maxLength={20} placeholder="e.g. 98765 43210" {...field('phone')} /></Field>
            <Field label="Email" error={err('email')}><input type="email" maxLength={255} {...field('email')} /></Field>
          </div>
        </Section>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Drawer>
  );
}
