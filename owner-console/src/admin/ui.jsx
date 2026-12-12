import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, ArrowUpRight, ArrowDownRight, ArrowUp, ArrowDown, Search, X } from 'lucide-react';
import { Area as AreaFill, AreaChart, ResponsiveContainer } from 'recharts';
import '@fontsource-variable/urbanist';
import '../modules/procurement/procurement.css';
import { Button, Card as ProcCard, Drawer, Field, Section, StatusBadge, inputClass } from '../modules/procurement/components/ui';
import { PageHead as ProcHead, Avatar, FilterPills, Area, Bars, Split, Shelf, Ring } from '../modules/procurement/components/board';

// The Owner Console design system. It is the Procurement module's look (iris + ink palette, Urbanist, pill buttons,
// rounded white cards, dark boards), exposed under the names the console pages already use. Page code should not
// carry colours or radii of its own: add to this file instead.
// Re-exported straight from Procurement so there is one definition of each:
export { Drawer, Field, Section, StatusBadge, Avatar, FilterPills, Area, Bars, Split, Shelf, Ring };

export const inr = (n) => (Number(n) < 0 ? '-' : '') + '₹' + Math.abs(Number(n)).toLocaleString('en-IN');

/* ---------- Page ---------- */
// "procurement" is the class that carries the font, text colour and focus ring (see procurement.css).
export const Page = ({ children }) => <div className="procurement space-y-5">{children}</div>;
export const PageHead = ({ title, sub, children }) => <ProcHead title={title} subtitle={sub} actions={children} />;
export const Toolbar = ({ children }) => <div className="flex flex-wrap items-center gap-3">{children}</div>;
export const DemoChip = () => <span className="inline-flex items-center rounded-full bg-iris-100 px-3 py-1 text-xs font-semibold text-iris-800">Demo data</span>;

/* ---------- Status pill ---------- */
const TAG_TONE = {
  'Low Stock': 'amber', Pending: 'amber', Due: 'amber',
  'Out of Stock': 'red', Cancelled: 'red', Overdue: 'red',
  Inactive: 'slate', Approved: 'blue', Ordered: 'violet',
};
export const Tag = ({ children }) => <StatusBadge tone={TAG_TONE[children] || 'green'} label={children} />;

/* ---------- Cards ---------- */
export function Card({ title, action, flush = false, className = '', children }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <ProcCard title={title} actions={action}>
        <div className={flush ? '' : `px-5 pb-5 ${title ? '' : 'pt-5'}`}>{children}</div>
      </ProcCard>
    </div>
  );
}

/** Dark surface for the things that need attention (the Procurement "board"). */
export function DarkCard({ title, action, children }) {
  return (
    <section className="rise rounded-[30px] bg-ink-900 p-3 text-white md:p-4">
      <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const KPI_TONE = {
  blue: ['text-iris-600', '#5546e0'], amber: ['text-amber-500', '#f2b35d'], rose: ['text-rose-500', '#e4607f'],
  emerald: ['text-emerald-600', '#57b894'], violet: ['text-iris-600', '#9288f5'],
};

export function Delta({ pct, invert = false, suffix = '' }) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const good = invert ? pct <= 0 : pct >= 0;
  const Icon = pct >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${good ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
      <Icon className="h-3.5 w-3.5" />{Math.abs(pct).toFixed(1)}%{suffix}
    </span>
  );
}

/** One number that matters. Optional: change pill (delta), sparkline (spark), or any picture as children. */
export function Kpi({ label, value, note, icon: Icon, tone = 'blue', delta, invert, spark, children }) {
  const gid = useId().replace(/:/g, '');
  const [iconCls, color] = KPI_TONE[tone] || KPI_TONE.blue;
  const visual = children || (spark && spark.length > 1);
  return (
    <div className="rise relative flex min-w-0 flex-col overflow-hidden rounded-3xl border border-white bg-gradient-to-b from-white to-[#f7f6fe] shadow-[0_1px_2px_rgba(40,34,110,0.06)]">
      <div className={`px-5 pt-4 ${visual ? '' : 'pb-4'}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink-700">{label}</span>
          {Icon && <span className="grid h-8 w-8 place-items-center rounded-xl border border-ink-100 bg-white"><Icon className={`h-4 w-4 ${iconCls}`} /></span>}
        </div>
        <div className="mt-1 truncate text-[1.75rem] font-bold leading-tight tracking-tight text-ink-900 tabular-nums">{value}</div>
        {(delta != null || note) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <Delta pct={delta} invert={invert} />
            {note && <span className="text-[13px] text-ink-500">{note}</span>}
          </div>
        )}
      </div>
      {visual && (
        <div className="mt-auto pt-3">
          {children || (
            <div className="h-[4.5rem]" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={spark.map((v) => ({ v }))} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                  <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0.03} /></linearGradient></defs>
                  <AreaFill type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${gid})`} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const COLS = { 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4' };
export const KpiGrid = ({ cols = 4, children }) => <div className={`grid grid-cols-1 gap-3 ${COLS[cols]}`}>{children}</div>;
export const Grid2 = ({ children }) => <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">{children}</div>;

/* ---------- Controls ---------- */
const field = inputClass.replace('w-full ', '');
export const inputCls = field;
export const Input = React.forwardRef(({ className = '', ...p }, ref) => <input ref={ref} {...p} className={`${field} ${className}`} />);
export const Select = ({ className = '', children, ...p }) => <select {...p} className={`${field} ${className}`}>{children}</select>;

export function SearchBox({ className = '', ...p }) {
  return (
    <label className={`relative block ${className}`}>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input type="text" {...p} className={`${field} w-full !rounded-full !pl-10`} />
    </label>
  );
}

/** Filter pills on a white track. options: [{ value, label, count? }] */
export const Pills = (props) => <div className="max-w-full rounded-full bg-white"><FilterPills {...props} /></div>;

const BTN = {
  primary: ['primary', ''], outline: ['secondary', ''],
  default: ['secondary', '!px-3.5 !py-1.5 !text-xs'], danger: ['danger', '!px-3.5 !py-1.5 !text-xs'],
  glass: ['glass', '!px-3.5 !py-1.5 !text-xs'],
};
export const Btn = ({ variant = 'default', className = '', ...p }) => {
  const [v, size] = BTN[variant];
  return <Button variant={v} className={`${size} ${className}`} {...p} />;
};

/** The dark pill menu from Procurement. */
export function Tabs({ list, value, onChange }) {
  return (
    <div role="tablist" className="no-scrollbar flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-ink-900 p-1.5">
      {list.map((t) => (
        <button key={t} role="tab" aria-selected={t === value} onClick={() => onChange(t)}
          className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
            t === value ? 'bg-gradient-to-r from-iris-600 to-iris-500 text-white' : 'text-ink-300 hover:bg-white/10 hover:text-white'}`}>
          {t}
        </button>
      ))}
    </div>
  );
}

/* ---------- Table (use inside <Card flush>) ---------- */
export function DataTable({ headers, rows, empty = 'Nothing to show.', rowClass }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-ink-100 text-xs text-ink-500">
            {headers.map((h) => <th key={h} className="whitespace-nowrap px-5 py-3 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`border-b border-ink-100 last:border-0 hover:bg-iris-50 ${rowClass?.(i) || ''}`}>
              {r.map((c, j) => <td key={j} className={`px-5 py-3 ${j === 0 ? 'font-semibold text-ink-900' : 'whitespace-nowrap text-ink-700'}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="px-6 py-10 text-center text-ink-500">{empty}</p>}
    </div>
  );
}

/** Table with clickable, sortable headers. columns: [{ key, label, render?(row), value?(row) for sorting, align? }]. Use inside <Card flush>. */
export function SortableTable({ columns, rows, sort, onSort, onRowClick, empty = 'Nothing to show.', rowKey }) {
  const sorted = React.useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!col) return rows;
    const val = (r) => (col.value ? col.value(r) : r[col.key]);
    const dir = sort.dir === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
    });
  }, [rows, columns, sort]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-ink-100 text-xs text-ink-500">
            {columns.map((c) => {
              const on = sort?.key === c.key;
              return (
                <th key={c.key} aria-sort={on ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined} className={`whitespace-nowrap px-5 py-3 font-semibold ${c.align === 'right' ? 'text-right' : ''}`}>
                  {c.sortable === false ? c.label : (
                    <button type="button" onClick={() => onSort({ key: c.key, dir: on && sort.dir === 'asc' ? 'desc' : 'asc' })}
                      className={`inline-flex items-center gap-1 rounded-md hover:text-ink-900 ${on ? 'text-ink-900' : ''}`}>
                      {c.label}{on && (sort.dir === 'desc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                    </button>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i} onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`border-b border-ink-100 last:border-0 hover:bg-iris-50 ${onRowClick ? 'cursor-pointer' : ''}`}>
              {columns.map((c, j) => (
                <td key={c.key} className={`px-5 py-3 ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${j === 0 ? 'font-semibold text-ink-900' : 'whitespace-nowrap text-ink-700'} ${c.nowrap ? 'whitespace-nowrap' : ''}`}>
                  {c.render ? c.render(r) : r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length === 0 && <p className="px-6 py-10 text-center text-ink-500">{empty}</p>}
    </div>
  );
}

/* ---------- Charts (CSS only) ---------- */
export function BarChart({ a, b, labels, tips }) {
  return (
    <div className="flex h-64 items-end justify-between gap-2 border-b border-ink-100 px-2 pt-6">
      {a.map((v, i) => (
        <div key={i} className="group flex h-full flex-1 flex-col">
          <div className="flex min-h-0 flex-1 items-end gap-1" title={tips ? tips[i] : undefined}>
            <div style={{ height: `${v}%` }} className="max-w-[44px] flex-1 rounded-t-lg bg-gradient-to-t from-iris-600 to-iris-300 transition-all group-hover:from-iris-700" />
            {b && <div style={{ height: `${b[i]}%` }} className="max-w-[44px] flex-1 rounded-t-lg bg-amber-400 transition-all group-hover:bg-amber-500" />}
          </div>
          <span className="pt-2 text-center text-xs font-medium text-ink-500">{labels?.[i]}</span>
        </div>
      ))}
    </div>
  );
}

export function HealthBar({ label, count, pct, color }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm font-semibold">
        <span className="text-ink-700">{label} <span className="font-medium text-ink-500">({pct}%)</span></span>
        <span className="text-ink-900">{count}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink-100">
        <div className={`${color} h-full rounded-full`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ---------- Toast (sits above the chat button) ---------- */
export function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div role="status" className="fixed bottom-20 right-5 z-50 flex items-center gap-3 rounded-2xl bg-ink-900 py-3 pl-4 pr-3 text-white shadow-[0_18px_50px_-12px_rgba(40,34,110,0.55)]">
      {toast.type === 'error'
        ? <AlertCircle className="h-5 w-5 flex-shrink-0 text-rose-400" />
        : <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-400" />}
      <p className="text-sm font-semibold">{toast.message}</p>
      <button onClick={onClose} aria-label="Dismiss" className="ml-1 grid h-7 w-7 place-items-center rounded-full text-ink-300 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
    </div>
  );
}

/* ---------- Add / edit form: opens as a drawer, like Procurement ---------- */
// fields: [{ name, label, type: 'text'|'email'|'number'|'date'|'select', options?, required? }]
export function FormModal({ title, fields, initial = {}, submitLabel = 'Save', onSubmit, onClose }) {
  const [vals, setVals] = useState(() =>
    Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? (f.type === 'select' ? f.options[0] : '')])));
  const formId = useId();
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);

  return (
    <Drawer open title={title} onClose={onClose} width="max-w-md"
      footer={<><Btn type="button" variant="outline" onClick={onClose}>Cancel</Btn><Btn type="submit" form={formId} variant="primary">{submitLabel}</Btn></>}>
      <form id={formId} onSubmit={(e) => { e.preventDefault(); onSubmit(vals); }}>
        <Section title="Details">
          <div className="space-y-4">
            {fields.map((f, i) => (
              <Field key={f.name} label={f.label}>
                {f.type === 'select' ? (
                  <Select id={`f-${f.name}`} className="w-full" value={vals[f.name]} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })}>
                    {f.options.map((o) => <option key={o}>{o}</option>)}
                  </Select>
                ) : (
                  <Input id={`f-${f.name}`} ref={i === 0 ? first : undefined} className="w-full" type={f.type || 'text'}
                    required={f.required !== false} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? 'any' : undefined}
                    value={vals[f.name]} onChange={(e) => setVals({ ...vals, [f.name]: e.target.value })} />
                )}
              </Field>
            ))}
          </div>
        </Section>
      </form>
    </Drawer>
  );
}

const STATUS_TONE = {
  draft: 'slate', pending_approval: 'amber', approved: 'blue', sent: 'violet', confirmed: 'green', dispatched: 'violet',
  out_for_delivery: 'violet', delivered: 'green', closed: 'slate', declined: 'red', cancelled: 'red',
  matched: 'green', mismatch: 'red', needs_review: 'amber', not_matched: 'amber',
  paid: 'green', pending: 'amber', processing: 'blue', rejected: 'red', active: 'green', inactive: 'slate',
};
/** Pill for any workflow status coming from the ERP (PO, invoice match, payment, product). */
export const StatusPill = ({ status }) => (
  <StatusBadge tone={STATUS_TONE[status] || 'slate'} label={String(status ?? '—').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())} />
);
