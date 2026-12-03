import React, { useId, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Button, LoadState } from './ui';

// The big pieces of a Procurement page: heading, number boxes with small charts, and the work board.

export function PageHead({ title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 mb-6">
      <div>
        <h1 className="disp text-6xl md:text-7xl">{title}</h1>
        {subtitle && <p className="inline-block mt-3 bg-yellow-300 px-3 py-1 font-semibold">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatRow({ children }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px bg-slate-900 border border-slate-900 mb-6">{children}</div>;
}

/** One number that matters. onClick: jump to the rows behind it. */
export function StatCard({ label, value, unit, note, onClick, children }) {
  const Box = onClick ? 'button' : 'div';
  return (
    <Box type={onClick && 'button'} onClick={onClick} className={`group min-w-0 flex flex-col bg-white p-4 text-left ${onClick ? 'hover:bg-yellow-300 transition-colors' : ''}`}>
      <span className="flex items-start justify-between gap-2">
        <span className="lbl text-[13px]">{label}</span>
        {onClick && <ArrowUpRight className="w-5 h-5 flex-shrink-0" aria-hidden="true" />}
      </span>
      <span className="disp block mt-3 text-5xl truncate pb-0.5">
        {value}{unit && <span className="lbl ml-2 text-sm">{unit}</span>}
      </span>
      {note && <span className="block mt-1 text-sm text-slate-600 group-hover:text-slate-900">{note}</span>}
      {children && <span className="block mt-auto pt-4">{children}</span>}
    </Box>
  );
}

/** items: [{ label, value, title }] */
export function Bars({ items }) {
  const max = Math.max(1, ...items.map(i => i.value));
  return (
    <span className="flex items-end gap-1.5 h-16">
      {items.map((i, n) => (
        <span key={n} className="flex-1 h-full flex flex-col justify-end gap-1.5" title={i.title}>
          <span className={`block w-full ${i.value ? 'bg-slate-900' : 'bg-slate-300'}`} style={{ height: i.value ? `${20 + (i.value / max) * 50}%` : 2 }} />
          <span className="lbl block text-center text-[11px] leading-none">{i.label}</span>
        </span>
      ))}
    </span>
  );
}

/** A line over `values`, oldest first, with a printed-dots fill. */
export function Area({ values, label }) {
  const id = useId();
  if (values.length < 2) return null;
  const max = Math.max(...values) || 1;
  const points = values.map((v, i) => [(i / (values.length - 1)) * 240, 58 - (v / max) * 52]);
  const line = points.map(p => p.join(',')).join(' ');
  return (
    <svg viewBox="0 0 240 60" preserveAspectRatio="none" className="block w-full h-16 border-b border-slate-900" role="img" aria-label={label}>
      <defs>
        <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r="0.9" fill="#0f172a" /></pattern>
      </defs>
      <polygon points={`0,60 ${line} 240,60`} fill={`url(#${id})`} opacity="0.55" />
      <polyline points={line} fill="none" stroke="#0f172a" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A share of a whole, as a solid bar. parts: [{ label, value, className }] */
export function Split({ parts }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <>
      <span className="flex h-4 border border-slate-900 bg-white">
        {total > 0 && parts.filter(p => p.value > 0).map(p => <span key={p.label} className={p.className} style={{ flexGrow: p.value }} />)}
      </span>
      <span className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[13px]">
        {parts.map(p => (
          <span key={p.label} className="inline-flex items-center gap-1.5"><span className={`w-2.5 h-2.5 border border-slate-900 ${p.className}`} />{p.label} {p.value}</span>
        ))}
      </span>
    </>
  );
}

/** Initials in a black square. */
export function Mark({ name, size = 'w-10 h-10 text-base' }) {
  const initials = String(name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2);
  return <span aria-hidden="true" className={`lbl grid place-items-center flex-shrink-0 bg-slate-900 text-white ${size}`}>{initials}</span>;
}

export function FilterTabs({ options, value, onChange, label }) {
  return (
    <div className="no-scrollbar flex overflow-x-auto" role="group" aria-label={label}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`lbl flex items-center gap-2 px-4 py-3.5 text-[13px] whitespace-nowrap border-l border-slate-700 -outline-offset-4 ${on ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white hover:bg-slate-800'}`}
          >
            {o.label}
            {o.count != null && <span className={`px-1.5 leading-5 tabular-nums ${on ? 'bg-yellow-300' : 'bg-slate-700 text-white'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

const isWide = () => window.matchMedia('(min-width: 1280px)').matches;

/**
 * The work board: list on the left, the chosen row's sheet on the right.
 * On smaller screens there is no sheet: a tap opens the drawer.
 */
export function Board({ title, filters, list, rows, rowKey, row, detail, onOpen, emptyTitle, emptyText }) {
  const [chosen, setChosen] = useState(null);
  const current = rows.find(r => rowKey(r) === chosen) || rows[0];
  return (
    <section className="border border-slate-900 bg-white">
      <div className="flex flex-col md:flex-row md:items-stretch md:justify-between bg-slate-900 text-white">
        <h2 className="disp px-4 pt-3.5 pb-2 md:py-3 text-2xl whitespace-nowrap">{title}</h2>
        {filters}
      </div>
      <LoadState loading={list.loading} error={list.error} offline={list.offline} empty={rows.length === 0} emptyTitle={emptyTitle} emptyText={emptyText}>
        {current && (
          <div className={`grid grid-cols-1 xl:grid-cols-[24rem_minmax(0,1fr)] ${list.loading ? 'opacity-50' : ''}`}>
            <ul className="xl:max-h-[34rem] xl:overflow-y-auto xl:border-r border-slate-900">
              {rows.map(r => {
                const { name, sub, badge, value } = row(r);
                const on = rowKey(r) === rowKey(current);
                return (
                  <li key={rowKey(r)} className="border-b border-slate-300 last:border-b-0">
                    <button
                      type="button"
                      aria-current={on || undefined}
                      onClick={() => (isWide() ? setChosen(rowKey(r)) : onOpen(r))}
                      onDoubleClick={() => onOpen(r)}
                      className={`w-full flex items-center gap-3 text-left px-4 py-3 -outline-offset-4 ${on ? 'hover:bg-slate-100 xl:bg-blue-600 xl:text-white xl:hover:bg-blue-600' : 'hover:bg-slate-100'}`}
                    >
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold truncate">{name}</span>
                        <span className={`block text-[13px] truncate ${on ? 'text-slate-600 xl:text-white' : 'text-slate-600'}`}>{sub}</span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="font-bold tabular-nums whitespace-nowrap">{value}</span>
                        {badge}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="hidden xl:flex flex-col min-h-[30rem]">{detail(current)}</div>
          </div>
        )}
      </LoadState>
    </section>
  );
}

/** Top of the sheet: what it is, and where it stands. */
export function SheetHead({ over, title, badges, name, side }) {
  return (
    <div className="flex items-start justify-between gap-6 p-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><span className="lbl text-sm mr-1">{over}</span>{badges}</div>
        <h3 className="disp mt-4 text-5xl">{title}</h3>
      </div>
      {name && (
        <div className="flex items-center gap-3 max-w-[45%]">
          <Mark name={name} />
          <span className="min-w-0"><span className="block font-bold leading-tight">{name}</span><span className="block text-sm text-slate-600">{side}</span></span>
        </div>
      )}
    </div>
  );
}

/** A grid of facts with ruled cells. items: [label, value] */
export function Facts({ items }) {
  return (
    <dl className="grid grid-cols-2 gap-px bg-slate-900 border-y border-slate-900">
      {items.map(([k, v]) => (
        <div key={k} className="flex flex-col bg-white px-6 py-3.5 min-w-0">
          <dt className="lbl text-xs text-slate-600">{k}</dt>
          <dd className="mt-0.5 text-lg font-bold tabular-nums first-letter:uppercase truncate">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Where something is in its journey. at = index of the current step; done = everything is finished. */
export function Journey({ steps, at, done = false }) {
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-900 border border-slate-900">
      {steps.map((s, i) => {
        const past = i < at || done;
        const now = i === at && !done;
        return (
          <li key={s} aria-current={now ? 'step' : undefined} className={`lbl flex items-center gap-2 px-3 py-2.5 text-[13px] leading-tight ${past ? 'bg-slate-900 text-white' : now ? 'bg-yellow-300' : 'bg-white text-slate-600'}`}>
            <span className="tabular-nums">{i + 1}</span>{s}
          </li>
        );
      })}
    </ol>
  );
}

export function SheetFoot({ text, children }) {
  return (
    <div className="mt-auto border-t border-slate-900 flex items-stretch justify-between">
      <p className="flex-1 self-center px-6 py-4">{text}</p>
      <div className="flex">{children}</div>
    </div>
  );
}

/** Fills the corner of the sheet. `quiet` for the second choice. */
export function SheetButton({ quiet, children, ...props }) {
  return (
    <Button variant={quiet ? 'secondary' : 'primary'} className="!border-0 !border-l !border-slate-900 px-6 py-5 -outline-offset-4" {...props}>
      {children}<ArrowRight className="w-4 h-4" />
    </Button>
  );
}
