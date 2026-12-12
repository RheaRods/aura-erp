import React, { useState } from 'react';
import { Plus, UserPlus } from 'lucide-react';
import useSuppliers from '../hooks/useSuppliers';
import { Button, ErrorNote } from './ui';
import DiscoverySoon from './DiscoverySoon';
import SupplierPickRow, { groupSuppliers } from './SupplierPickRow';

const FIRST = 6;

/** Vendor Ranking when nobody is known to sell the product: say so, and show what can be done. */
export default function NoSellerYet({ productName, allSaidNo, excludedIds, pickedIds, onAdd }) {
  const { rows, loading, error } = useSuppliers({ perPage: 100 });
  const [all, setAll] = useState(false);
  const full = pickedIds.length >= 3;

  return (
    <section aria-label="No supplier yet" className="min-w-0 space-y-4">
      <div className="rounded-[26px] bg-white p-5 sm:p-6">
        <h2 className="text-xl font-bold text-ink-900">{allSaidNo ? `Nobody is left who sells ${productName}` : `No supplier for ${productName} yet`}</h2>
        <p className="mt-1 text-ink-600">
          {allSaidNo ? "The ones who sell it said no or didn't answer." : 'None of your suppliers has it on their list.'} You can still order it: ask a supplier for the price and add them here.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          <div className="flex items-start gap-4 rounded-[24px] bg-ink-50 p-5">
            <span className="grid place-items-center w-11 h-11 flex-shrink-0 rounded-2xl bg-white text-iris-600"><UserPlus className="w-5 h-5" /></span>
            <div>
              <p className="text-[17px] font-bold text-ink-900">Use a supplier you know</p>
              <p className="mt-1 text-sm text-ink-600">Pick one, or add a new one, and type the price.</p>
              <Button variant="primary" className="mt-3" disabled={full} onClick={() => onAdd(undefined)}><Plus className="w-4 h-4" /> Add by yourself</Button>
            </div>
          </div>
          <DiscoverySoon />
        </div>
      </div>

      {error && <ErrorNote>Couldn't load your suppliers: {error}</ErrorNote>}
      {loading && !rows.length && <p className="px-2 text-sm text-ink-500">Loading your suppliers…</p>}
      {rows.length > 0 && groupSuppliers(rows).map(([title, list]) => (
        <div key={title}>
          <h3 className="px-2 pb-2 text-lg font-bold text-ink-900">{title}</h3>
          {list.length === 0 ? <p className="px-2 text-sm text-ink-500">None yet.</p> : (
            <ul className="space-y-2">
              {(all ? list : list.slice(0, FIRST)).map(s => {
                const at = pickedIds.indexOf(s.supplier_id);
                const out = excludedIds.includes(s.supplier_id);
                return (
                  <li key={s.supplier_id} className={`flex items-center gap-3 rounded-[24px] bg-white p-4 border ${at >= 0 ? 'border-iris-400' : 'border-transparent'}`}>
                    <SupplierPickRow supplier={s}>
                      <Button className="flex-shrink-0" disabled={at >= 0 || out || full} onClick={() => onAdd(s)} aria-label={`Add ${s.name}`}>
                        {out ? 'Said no' : at >= 0 ? `Number ${at + 1}` : <><Plus className="w-4 h-4" /> Add</>}
                      </Button>
                    </SupplierPickRow>
                  </li>
                );
              })}
            </ul>
          )}
          {!all && list.length > FIRST && <Button className="mt-2" onClick={() => setAll(true)}>Show all {list.length}</Button>}
        </div>
      ))}
    </section>
  );
}
