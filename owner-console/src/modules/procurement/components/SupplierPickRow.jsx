import React from 'react';
import { MapPin } from 'lucide-react';
import { Avatar } from './board';

/** One supplier in a short list: who they are, and whether the store bought from them before. */
export default function SupplierPickRow({ supplier: s, children }) {
  const onTime = s.past_orders ? Math.round((s.on_time_orders / s.past_orders) * 100) : null;
  return (
    <>
      <Avatar name={s.name} />
      <span className="flex-1 min-w-0 text-left">
        <span className="block font-bold text-ink-900">{s.name}</span>
        <span className="block text-sm text-ink-500">
          <MapPin className="inline w-3.5 h-3.5 -mt-0.5" /> {s.city || 'No city'} · {onTime != null
            ? `${s.past_orders} past ${s.past_orders === 1 ? 'order' : 'orders'}, ${onTime}% on time`
            : s.ordered_before ? 'Ordered before' : 'Never ordered from'}
        </span>
      </span>
      {children}
    </>
  );
}

/** The store's own suppliers first, then the ones the discovery module found. */
export const groupSuppliers = rows => [
  ['Your suppliers', rows.filter(s => s.source !== 'discovered')],
  ['Found by search', rows.filter(s => s.source === 'discovered')],
];
