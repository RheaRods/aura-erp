import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useMutation } from '../hooks/useApi';
import useSuppliers from '../hooks/useSuppliers';
import { Button, Drawer, ErrorNote, Field, Notice, Section, inputClass } from './ui';
import SupplierPickRow from './SupplierPickRow';
import { num, todayISO } from '../utils/format';

const MAX = 5;

/** In 2 days, but not after the day the goods are needed. */
function defaultReplyBy(requiredDate) {
  const today = todayISO();
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 2);
  const soon = d.toISOString().slice(0, 10);
  const needed = requiredDate?.slice(0, 10);
  return needed && needed < soon ? (needed > today ? needed : today) : soon;
}

/** Choose who to ask, and email each of them a link to fill in their price. */
export default function AskPricesDrawer({ open, request, productName, unit, sellers, startWith, excludedIds, answeredIds, mail, onClose, onAsked }) {
  const [chosen, setChosen] = useState([]);
  const [replyBy, setReplyBy] = useState('');
  const [note, setNote] = useState('');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const { rows, loading, error } = useSuppliers({ perPage: 100, search, enabled: open });
  const ask = useMutation(body => procurementApi.askPrices(request.id, body));

  useEffect(() => {
    if (!open) return;
    setChosen(startWith);
    setReplyBy(defaultReplyBy(request.required_date));
    setNote('');
    setInput('');
    setSearch('');
    ask.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    const id = setTimeout(() => setSearch(input), 350);
    return () => clearTimeout(id);
  }, [input]);

  const can = s => !excludedIds.includes(s.supplier_id) && !answeredIds.includes(s.supplier_id);
  const sellerIds = sellers.map(s => s.supplier_id);
  const q = input.trim().toLowerCase();
  const matches = s => !q || `${s.name} ${s.city || ''}`.toLowerCase().includes(q);
  const info = Object.fromEntries(rows.map(s => [s.supplier_id, s])); // has the past orders, for the line under the name
  const groups = [
    ['They sell this', sellers.filter(s => can(s) && matches(s)).map(s => info[s.supplier_id] || { ...s, past_orders: s.deliveries, on_time_orders: ((s.on_time_pct || 0) * s.deliveries) / 100 })],
    [sellers.length ? 'Other suppliers' : 'Your suppliers', rows.filter(s => can(s) && !sellerIds.includes(s.supplier_id))],
  ].filter(([, list]) => list.length);

  const toggle = id => setChosen(c => (c.includes(id) ? c.filter(x => x !== id) : c.length < MAX ? [...c, id] : c));
  const submit = async () => {
    const res = await ask.run({ supplier_ids: chosen, reply_by: replyBy, note: note.trim() || null });
    if (res) onAsked(res);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Ask for prices"
      subtitle={`${num(request.quantity)} ${unit || ''} ${productName}. This doesn't order anything yet.`}
      footer={
        <>
          <span className="mr-auto self-center text-sm text-ink-600">{chosen.length ? `${chosen.length} chosen` : 'Choose 2 or more, so you can compare'}</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={ask.busy} disabled={!chosen.length || !replyBy} onClick={submit}>
            {mail?.mode === 'live' ? 'Send' : 'Send test'} {chosen.length > 1 ? 'emails' : 'email'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {mail?.mode === 'test' && <Notice>Test mode: the emails go to <b>{mail.to}</b>, not to the suppliers.</Notice>}
        {mail?.mode === 'log' && <Notice>Test mode: the emails are only written to the backend log.</Notice>}
        {mail?.mode === 'off' && <Notice>Emailing suppliers is switched off, so nothing can be sent.</Notice>}
        {ask.error && <ErrorNote>{ask.error}</ErrorNote>}
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>

      <div className="mt-3">
        <Section title="The email">
          <div className="space-y-4">
            <Field label="Answer by" required error={ask.fieldErrors.reply_by}>
              <input type="date" min={todayISO()} value={replyBy} onChange={e => setReplyBy(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Your message (optional)" hint="We already ask for the price, the discount and the first day they can deliver." error={ask.fieldErrors.note}>
              <textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. We can order this every month" className={inputClass} />
            </Field>
          </div>
        </Section>
      </div>

      <input value={input} onChange={e => setInput(e.target.value)} placeholder="Search name or city" aria-label="Search suppliers" className={`${inputClass} mt-4`} />
      {groups.map(([title, list]) => (
        <fieldset key={title} className="mt-4">
          <legend className="px-1 pb-2 font-bold text-ink-900">{title}</legend>
          <div className="space-y-2">
            {list.map(s => {
              const on = chosen.includes(s.supplier_id);
              const full = !on && chosen.length >= MAX;
              return (
                <label
                  key={s.supplier_id}
                  className={`flex items-center gap-3 rounded-[24px] bg-white p-4 border focus-within:ring-2 focus-within:ring-iris-400 ${on ? 'border-iris-500' : 'border-transparent'} ${full ? 'opacity-50' : 'cursor-pointer hover:border-iris-300'}`}
                >
                  <SupplierPickRow supplier={s}>
                    <input type="checkbox" className="sr-only" checked={on} disabled={full} onChange={() => toggle(s.supplier_id)} />
                    <span aria-hidden="true" className={`grid place-items-center w-7 h-7 flex-shrink-0 rounded-[10px] border-2 ${on ? 'bg-iris-600 border-iris-600 text-white' : 'border-ink-300'}`}>{on && <Check className="w-4 h-4" strokeWidth={3} />}</span>
                  </SupplierPickRow>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      {!error && groups.length === 0 && <p className="mt-4 px-1 text-sm text-ink-500">{loading ? 'Loading…' : 'No supplier found.'}</p>}
      {chosen.length >= MAX && <p className="mt-3 px-1 text-sm text-ink-600">You can ask {MAX} suppliers at a time.</p>}
    </Drawer>
  );
}
