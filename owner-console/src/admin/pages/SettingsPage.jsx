import React, { useState } from 'react';
import { Page, PageHead, Section, Field, Btn, Input, Select, Avatar } from '../ui';

const DEFAULTS = {
  shopName: 'Aura Mart', address: '12 Linking Road, Bandra West, Mumbai 400050', phone: '+91 22 4000 1200',
  email: 'hello@aurastore.in', gst: '27ABCDE1234F1Z5', currency: 'INR (₹)',
};

export default function SettingsPage({ onSaved }) {
  const [saved, setSaved] = useState(DEFAULTS);
  const [form, setForm] = useState(DEFAULTS);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const text = (k, label, type) => <Field label={label}><Input id={k} type={type} className="w-full" value={form[k]} onChange={set(k)} /></Field>;
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  return (
    <Page>
      <PageHead title="Shop Settings" sub="Admin-only configuration." />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <section className="rise rounded-[30px] bg-ink-900 p-6 text-white">
          <Avatar name={saved.shopName} size="w-14 h-14 text-lg" />
          <h2 className="mt-4 text-xl font-bold">{saved.shopName}</h2>
          <p className="mt-1 text-sm text-ink-300">{saved.address}</p>
          <dl className="mt-5 space-y-3 text-sm">
            {[['Phone', saved.phone], ['Email', saved.email], ['GST / Business ID', saved.gst], ['Currency', saved.currency]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/[0.06] px-4 py-2.5"><dt className="text-xs text-ink-400">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>
            ))}
          </dl>
        </section>

        <form className="space-y-5 lg:col-span-2" onSubmit={(e) => { e.preventDefault(); setSaved(form); onSaved(); }}>
          <Section title="Store profile">
            <div className="space-y-4">
              {text('shopName', 'Shop name')}
              {text('address', 'Address')}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{text('phone', 'Phone')}{text('email', 'Email')}</div>
            </div>
          </Section>
          <Section title="Business & currency">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {text('gst', 'GST / Business ID')}
              <Field label="Currency">
                <Select id="currency" className="w-full" value={form.currency} onChange={set('currency')}><option>INR (₹)</option><option>USD ($)</option></Select>
              </Field>
            </div>
          </Section>
          <div className="flex justify-end gap-3">
            <Btn type="button" variant="outline" disabled={!dirty} onClick={() => setForm(saved)}>Cancel</Btn>
            <Btn type="submit" variant="primary">Save Changes</Btn>
          </div>
        </form>
      </div>
    </Page>
  );
}
