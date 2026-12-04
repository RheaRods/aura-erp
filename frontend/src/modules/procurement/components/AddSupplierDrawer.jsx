import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import useSuppliers from '../hooks/useSuppliers';
import { Button, Drawer, ErrorNote, Field, Section, inputClass } from './ui';
import SupplierFormDrawer from './SupplierFormDrawer';
import SupplierPickRow, { groupSuppliers } from './SupplierPickRow';
import { inr, num } from '../utils/format';

/** "Add by yourself": pick any supplier in the database, or type in a new one, and the price they gave. */
export default function AddSupplierDrawer({ open, initial, productName, quantity, unit, excludedIds, pickedIds, onClose, onAdd, onCreated }) {
  const [isNew, setIsNew] = useState(false); // typing in a supplier that isn't in the database yet
  const [chosen, setChosen] = useState(null);
  const [price, setPrice] = useState('');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const { rows, loading, error } = useSuppliers({ perPage: 100, search, enabled: open && !chosen });

  useEffect(() => {
    if (!open) return;
    setIsNew(false);
    setChosen(initial || null);
    setPrice('');
    setInput('');
    setSearch('');
  }, [open, initial]);
  useEffect(() => {
    const id = setTimeout(() => setSearch(input), 350);
    return () => clearTimeout(id);
  }, [input]);

  const ready = Boolean(chosen) && Number(price) > 0;
  const submit = e => {
    e?.preventDefault();
    if (ready) onAdd(chosen, Number(price));
  };
  const free = rows.filter(s => !excludedIds.includes(s.supplier_id) && !pickedIds.includes(s.supplier_id));

  if (open && isNew) {
    return <SupplierFormDrawer open onClose={() => setIsNew(false)} onSaved={s => { setChosen(s); setIsNew(false); onCreated(); }} />;
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add by yourself"
      subtitle={`Who can bring you ${productName}, and for how much?`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!ready} onClick={submit}>Add to my top 3</Button></>}
    >
      {chosen ? (
        <form onSubmit={submit}>
          <Section title="Supplier" action={<Button onClick={() => setChosen(null)}>Change</Button>}>
            <div className="flex items-center gap-3"><SupplierPickRow supplier={chosen} /></div>
          </Section>
          <Section title="Price">
            <Field label={`Price for 1 ${unit || 'piece'} (₹)`} required hint="Ask the supplier first. This price goes on the order.">
              <input autoFocus type="number" min="0.01" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="e.g. 45" className={inputClass} />
            </Field>
            {ready && <p className="mt-3 text-ink-700">{num(quantity)} × {inr(price)} = <b>{inr(Number(price) * Number(quantity || 0))}</b></p>}
          </Section>
        </form>
      ) : (
        <>
          <input value={input} onChange={e => setInput(e.target.value)} placeholder="Search name or city" aria-label="Search suppliers" className={inputClass} />
          <button type="button" onClick={() => setIsNew(true)} className="mt-3 w-full flex items-center gap-3 rounded-[24px] border-2 border-dashed border-iris-200 bg-iris-50 p-4 text-left hover:border-iris-400">
            <span className="grid place-items-center w-10 h-10 flex-shrink-0 rounded-2xl bg-white text-iris-600"><Plus className="w-5 h-5" /></span>
            <span><span className="block font-bold text-ink-900">Add new supplier</span><span className="block text-sm text-ink-600">Not in the list? Type in their details.</span></span>
          </button>
          {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
          {groupSuppliers(free).filter(([, list]) => list.length).map(([title, list]) => (
            <div key={title} className="mt-4">
              <h3 className="px-1 pb-2 font-bold text-ink-900">{title}</h3>
              <ul className="space-y-2">
                {list.map(s => (
                  <li key={s.supplier_id}>
                    <button type="button" onClick={() => setChosen(s)} className="w-full flex items-center gap-3 rounded-[24px] bg-white p-4 border border-transparent hover:border-iris-300">
                      <SupplierPickRow supplier={s} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!error && free.length === 0 && <p className="mt-4 px-1 text-sm text-ink-500">{loading ? 'Loading…' : 'No supplier found.'}</p>}
        </>
      )}
    </Drawer>
  );
}
