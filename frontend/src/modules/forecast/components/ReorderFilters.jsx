import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, Check, ChevronDown, Layers, ListChecks, Search, X } from 'lucide-react';

/*
 * One row above the reorder cards: a search box and three filters.
 *
 *   search       product or shelf name
 *   Suggestions  which kind of card: all, touching reorder level, forecasting
 *   Status       what has been decided: to review, approved, removed
 *   Sort         most urgent first, biggest quantity, lowest stock, name
 *
 * It only chooses what is listed. It never changes a card or a decision.
 */
export const SORTS = [
  { value: 'urgent', label: 'Most urgent' },
  { value: 'qty', label: 'Biggest quantity' },
  { value: 'stock', label: 'Lowest stock' },
  { value: 'name', label: 'Name A to Z' },
];

/** A dropdown that matches the page: rounded panel, soft hover, tick on the chosen row. */
function Pick({ Icon, label, value, onChange, options, end = false }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const box = useRef(null);
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const current = options[idx];

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const choose = (o) => { onChange(o.value); setOpen(false); };
  const onKey = (e) => {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setCursor(idx); setOpen(true); return; }
      setCursor((c) => (c + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault(); choose(options[cursor]);
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${current.label}`}
        onClick={() => { setCursor(idx); setOpen((o) => !o); }} onKeyDown={onKey}
        className={`inline-flex items-center gap-2 rounded-full pl-3.5 pr-3 py-2 text-sm font-semibold transition-colors ${
          open ? 'bg-iris-100 text-iris-800' : 'bg-iris-50 text-iris-700 hover:bg-iris-100'}`}
      >
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">{current.label}{current.count != null ? ` (${current.count})` : ''}</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <ul role="listbox" aria-label={label}
            className={`absolute left-0 ${end ? 'sm:left-auto sm:right-0' : ''} top-full mt-2 z-30 min-w-[13rem] rounded-[20px] bg-white p-1.5 shadow-[0_18px_40px_-12px_rgba(44,37,119,0.35)] ring-1 ring-ink-100`}>
          <li className="px-3 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500" aria-hidden="true">{label}</li>
          {options.map((o, i) => {
            const chosen = o.value === value;
            return (
              <li key={o.value} role="option" aria-selected={chosen}
                  onMouseEnter={() => setCursor(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}
                  className={`flex items-center justify-between gap-4 rounded-[14px] px-3 py-2 text-sm cursor-pointer transition-colors ${
                    chosen ? 'bg-iris-100 text-iris-800 font-semibold' : cursor === i ? 'bg-iris-50 text-ink-900' : 'text-ink-700'}`}>
                <span className="inline-flex items-center gap-2">
                  <Check className={`w-4 h-4 ${chosen ? 'text-iris-600' : 'opacity-0'}`} aria-hidden="true" />{o.label}
                </span>
                {o.count != null && <span className="text-xs tabular-nums text-ink-500">{o.count}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ReorderFilters({
  query, onQuery, kind, onKind, kinds, status, onStatus, statuses, sort, onSort, dirty, onClear,
}) {
  return (
    <section className="rise relative z-20 bg-white rounded-[26px] p-3 sm:p-4 flex flex-wrap items-center gap-3">
      <label className="flex-1 min-w-[14rem] flex items-center gap-3 rounded-full bg-ink-50 px-4 py-2.5 focus-within:ring-4 focus-within:ring-iris-100">
        <Search className="w-4 h-4 text-ink-500 shrink-0" />
        <input
          type="search" value={query} onChange={(e) => onQuery(e.target.value)}
          placeholder="Search a product or shelf"
          className="w-full bg-transparent text-sm text-ink-900 placeholder:text-ink-500 focus:outline-none"
          aria-label="Search suggestions"
        />
      </label>

      <Pick Icon={Layers} label="Suggestions" value={kind} onChange={onKind} options={[
        { value: 'all', label: 'All suggestions', count: kinds.all },
        { value: 'level', label: 'Reorder level', count: kinds.level },
        { value: 'forecast', label: 'Forecasting', count: kinds.forecast },
      ]} />
      <Pick Icon={ListChecks} label="Status" value={status} onChange={onStatus} options={[
        { value: 'review', label: 'To review', count: statuses.review },
        { value: 'approved', label: 'Approved', count: statuses.approved },
        { value: 'removed', label: 'Removed', count: statuses.removed },
      ]} />
      <Pick Icon={ArrowDownUp} label="Sort" value={sort} onChange={onSort} options={SORTS} end />

      {dirty && (
        <button type="button" onClick={onClear} aria-label="Clear search and filters"
                className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 px-3.5 py-2 text-sm font-semibold text-ink-700 hover:bg-iris-50">
          <X className="w-4 h-4" /> Clear
        </button>
      )}
    </section>
  );
}

export default ReorderFilters;
