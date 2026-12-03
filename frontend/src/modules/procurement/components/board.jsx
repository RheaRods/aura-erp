import React, { useId, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Button, LoadState } from './ui';

// The big pieces of a Procurement page: heading, number cards with small charts, and the dark work board.

export function PageHead({ title, subtitle, actions }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
      <div>
        <h1 className="text-3xl md:text-[2.5rem] font-bold tracking-tight text-ink-900 leading-none">{title}</h1>
        {subtitle && <p className="text-ink-500 mt-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatRow({ children }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-5">{children}</div>;
}

const ICON_TONES = { iris: 'text-iris-600', red: 'text-rose-500', amber: 'text-amber-500', green: 'text-emerald-600' };

/** One number that matters, with a picture of it underneath. */
export function StatCard({ label, value, unit, note, icon: Icon, tone = 'iris', children }) {
  return (
    <div className="rise relative flex flex-col min-h-[10.5rem] rounded-3xl border border-white bg-gradient-to-b from-white to-[#f7f6fe] shadow-[0_1px_2px_rgba(40,34,110,0.06)] overflow-hidden">
      <div className="px-5 pt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink-700">{label}</span>
          {Icon && <span className="grid place-items-center w-8 h-8 rounded-xl bg-white border border-ink-100"><Icon className={`w-4 h-4 ${ICON_TONES[tone]}`} /></span>}
        </div>
        <div className="mt-1 text-[1.75rem] leading-tight font-bold tracking-tight text-ink-900 tabular-nums truncate">
          {value}{unit && <span className="ml-1.5 text-base font-medium text-ink-500">{unit}</span>}
        </div>
        {note && <p className="text-[13px] text-ink-500">{note}</p>}
      </div>
      {children && <div className="mt-auto pt-3">{children}</div>}
    </div>
  );
}

/** items: [{ label, value, title }] */
export function Bars({ items }) {
  const max = Math.max(1, ...items.map(i => i.value));
  return (
    <div className="flex items-end gap-2 h-[4.5rem] px-5 pb-3">
      {items.map((i, n) => (
        <div key={n} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={i.title}>
          <div
            className={`w-full max-w-[18px] rounded-t-md ${i.value ? 'bg-gradient-to-b from-iris-600 to-iris-300' : 'bg-ink-100'}`}
            style={{ height: `${i.value ? 20 + (i.value / max) * 50 : 6}%` }}
          />
          <span className="text-[11px] leading-none text-ink-500">{i.label}</span>
        </div>
      ))}
    </div>
  );
}

/** A filled line over `values`, oldest first. */
export function Area({ values, label }) {
  const id = useId();
  if (values.length < 2) return null;
  const max = Math.max(...values) || 1;
  const points = values.map((v, i) => [(i / (values.length - 1)) * 200, 52 - (v / max) * 42]);
  const line = points.map(p => p.join(',')).join(' ');
  return (
    <svg viewBox="0 0 200 60" preserveAspectRatio="none" className="block w-full h-[4.5rem]" role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a6ff0" stopOpacity="0.35" />
          <stop offset="1" stopColor="#7a6ff0" stopOpacity="0.03" />
        </linearGradient>
      </defs>
      <polygon points={`0,60 ${line} 200,60`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke="#5546e0" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A share of a whole, as a thick bar. parts: [{ label, value, className }] */
export function Split({ parts }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="px-5 pb-4">
      <div className="flex gap-1 h-3">
        {total === 0 && <span className="flex-1 rounded-full bg-ink-100" />}
        {parts.filter(p => p.value > 0).map(p => <span key={p.label} className={`rounded-full ${p.className}`} style={{ flexGrow: p.value }} />)}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-2 text-xs text-ink-500">
        {parts.map(p => (
          <span key={p.label} className="inline-flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${p.className}`} />{p.label} {p.value}</span>
        ))}
      </div>
    </div>
  );
}

export function Ring({ value, size = 48, stroke = 5, color = '#5546e0', track = '#e6e4f6', children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid place-items-center flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * Math.min(1, value)} ${c}`} />}
      </svg>
      <span className="relative">{children}</span>
    </span>
  );
}

const GOODS = [
  { w: 20, h: 34, r: 4, c: '#5546e0' }, { w: 15, h: 26, r: 7, c: '#a59cf7' }, { w: 24, h: 22, r: 3, c: '#f2b35d' }, { w: 14, h: 36, r: 6, c: '#7a6ff0' },
  { w: 22, h: 28, r: 4, c: '#2a2d47' }, { w: 16, h: 24, r: 8, c: '#57b894' }, { w: 22, h: 34, r: 3, c: '#c9c3fb' }, { w: 18, h: 28, r: 5, c: '#5546e0' },
];

/** A store shelf: each product still waiting is an empty place on it. */
export function Shelf({ waiting }) {
  const empty = Math.min(waiting, GOODS.length);
  let x = 10;
  return (
    <svg viewBox="0 0 232 56" className="block w-full h-[4.5rem]" aria-hidden="true">
      {GOODS.map((g, i) => {
        const at = x;
        x += g.w + 8;
        const gone = i >= GOODS.length - empty;
        return gone
          ? <rect key={i} x={at + 0.5} y={46 - g.h} width={g.w - 1} height={g.h - 1} rx={g.r} fill="none" stroke="#a9a5c9" strokeDasharray="3 3" />
          : (
            <g key={i}>
              <rect x={at} y={46 - g.h} width={g.w} height={g.h} rx={g.r} fill={g.c} />
              <rect x={at} y={46 - g.h * 0.62} width={g.w} height={g.h * 0.28} fill="#fff" opacity="0.55" />
            </g>
          );
      })}
      <rect x="0" y="46" width="232" height="5" fill="#d8d4f0" />
      <rect x="0" y="51" width="232" height="5" fill="#e9e6f9" />
    </svg>
  );
}

const AVATARS = ['from-[#7a6ff0] to-[#5546e0]', 'from-[#f2b35d] to-[#dd8a2f]', 'from-[#5fc3a0] to-[#2f9272]', 'from-[#ee8aa5] to-[#cf5377]', 'from-[#6fb0ee] to-[#3b7fcb]'];

/** Coloured initials; the same name always gets the same colour. */
export function Avatar({ name, size = 'w-10 h-10 text-sm' }) {
  const text = String(name || '?');
  const color = AVATARS[[...text].reduce((s, ch) => s + ch.charCodeAt(0), 0) % AVATARS.length];
  const initials = text.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return <span aria-hidden="true" className={`grid place-items-center flex-shrink-0 rounded-2xl bg-gradient-to-br ${color} text-white font-bold ${size}`}>{initials}</span>;
}

export function FilterPills({ options, value, onChange, label }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto p-1" role="group" aria-label={label}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap capitalize transition-colors ${
              on ? 'bg-gradient-to-r from-iris-600 to-iris-500 text-white' : 'text-ink-600 hover:bg-white hover:text-ink-900'
            }`}
          >
            {o.label}
            {o.count != null && <span className={`min-w-[1.35rem] px-1 rounded-full text-xs leading-5 text-center tabular-nums ${on ? 'bg-white text-iris-700' : 'bg-white text-ink-600'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

const isWide = () => window.matchMedia('(min-width: 1280px)').matches;

/**
 * The dark work board: list on the left, the chosen row in a bright panel on
 * the right. On smaller screens there is no panel: a tap opens the drawer.
 */
export function Board({ title, filters, list, rows, rowKey, row, detail, onOpen, emptyTitle, emptyText }) {
  const [chosen, setChosen] = useState(null);
  const current = rows.find(r => rowKey(r) === chosen) || rows[0];
  return (
    <section className="rise relative rounded-[30px] bg-ink-900 text-white p-3 md:p-4">
      <div className="board-notch relative xl:absolute xl:top-0 xl:left-1/2 xl:-translate-x-1/2 -mt-3 md:-mt-4 xl:mt-0 mx-4 xl:mx-0 px-2 pb-1.5 mb-3 xl:mb-0 xl:max-w-[62%]">{filters}</div>
      <h2 className="px-3 pb-3 pt-1 text-lg font-bold">{title}</h2>
      <LoadState dark loading={list.loading} error={list.error} offline={list.offline} empty={rows.length === 0} emptyTitle={emptyTitle} emptyText={emptyText}>
        {current && (
          <div className={`grid grid-cols-1 xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] gap-4 xl:pt-3 transition-opacity ${list.loading ? 'opacity-60' : ''}`}>
            <ul className="dark-scroll space-y-1.5 xl:max-h-[31rem] xl:overflow-y-auto xl:pr-1">
              {rows.map(r => {
                const { name, sub, badge, value } = row(r);
                const on = rowKey(r) === rowKey(current);
                return (
                  <li key={rowKey(r)}>
                    <button
                      type="button"
                      aria-current={on || undefined}
                      onClick={() => (isWide() ? setChosen(rowKey(r)) : onOpen(r))}
                      onDoubleClick={() => onOpen(r)}
                      className={`w-full flex items-center gap-3 text-left rounded-[20px] p-2.5 pr-4 transition-colors bg-white/[0.045] hover:bg-white/10 ${on ? 'xl:bg-gradient-to-r xl:from-iris-600 xl:to-iris-500' : ''}`}
                    >
                      <Avatar name={name} />
                      <span className="flex-1 min-w-0">
                        <span className="block font-semibold truncate">{name}</span>
                        <span className={`block text-[13px] truncate ${on ? 'text-ink-300 xl:text-white/85' : 'text-ink-300'}`}>{sub}</span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="text-sm font-bold tabular-nums whitespace-nowrap">{value}</span>
                        {badge}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div key={rowKey(current)} className="rise hidden xl:flex flex-col rounded-[26px] bg-gradient-to-br from-[#5b50d3] to-[#6a5fdb] p-6 min-h-[27rem]">
              {detail(current)}
            </div>
          </div>
        )}
      </LoadState>
    </section>
  );
}

/** Top of the bright panel: what it is, and where it stands. */
export function PanelHead({ over, title, badges, name, side }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-sm text-white/85">{over}{badges}</div>
        <h3 className="mt-1.5 text-[1.75rem] leading-tight font-bold tracking-tight">{title}</h3>
      </div>
      {name && (
        <div className="flex items-center gap-2.5 max-w-[45%]">
          <Avatar name={name} />
          <span className="min-w-0"><span className="block font-semibold truncate">{name}</span><span className="block text-[13px] text-white/85 truncate">{side}</span></span>
        </div>
      )}
    </div>
  );
}

/** items: [label, value] */
export function Tiles({ items }) {
  return (
    <dl className="grid grid-cols-2 2xl:grid-cols-4 gap-3 mt-5">
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k} className="rounded-[20px] bg-white/[0.14] px-4 py-3 min-w-0">
          <dd className="text-lg font-bold tabular-nums capitalize truncate">{v}</dd>
          <dt className="text-[13px] text-white/85">{k}</dt>
        </div>
      ))}
    </dl>
  );
}

/** Where something is in its journey. at = index of the current step; done = everything is finished. */
export function Journey({ steps, at, done = false, dark = true }) {
  return (
    <ol className="grid mt-6" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((s, i) => {
        const past = i < at || done;
        const now = i === at && !done;
        const bar = past || now ? (dark ? 'bg-white' : 'bg-iris-600') : dark ? 'bg-white/25' : 'bg-ink-200';
        return (
          <li key={s} className="pr-2" aria-current={now ? 'step' : undefined}>
            <span className={`block h-1.5 rounded-full ${bar} ${now ? 'opacity-70' : ''}`} />
            <span className={`block mt-2 text-[13px] leading-tight ${now ? 'font-bold' : ''} ${past || now ? (dark ? 'text-white' : 'text-ink-900') : dark ? 'text-white/80' : 'text-ink-500'}`}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function PanelFoot({ text, children }) {
  return (
    <div className="mt-auto pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/20 pt-4">
        <p className="flex-1 min-w-[12rem] text-[15px] text-white/90">{text}</p>
        <div className="flex gap-2">{children}</div>
      </div>
    </div>
  );
}

export function PanelButton({ ghost, children, ...props }) {
  return (
    <Button variant={ghost ? 'glass' : 'white'} {...props}>
      {children}<ArrowUpRight className="w-4 h-4" />
    </Button>
  );
}
