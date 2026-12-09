import React, { useEffect } from 'react';
import { X, Loader2, AlertCircle, CloudOff, Inbox } from 'lucide-react';
import { inr } from '../utils/format';

// Small shared UI kit for the Procurement module (Tailwind, matches the app shell).

const BADGE_TONES = {
  slate: ['bg-ink-100 text-ink-700', 'bg-ink-400'],
  blue: ['bg-sky-100 text-sky-800', 'bg-sky-500'],
  amber: ['bg-amber-100 text-amber-900', 'bg-amber-500'],
  green: ['bg-emerald-100 text-emerald-800', 'bg-emerald-500'],
  red: ['bg-rose-100 text-rose-800', 'bg-rose-500'],
  violet: ['bg-iris-100 text-iris-800', 'bg-iris-500'],
};

// status -> tone, for request / PO / shortlist / attempt statuses
const STATUS_TONES = {
  draft: 'slate', pending: 'amber', pending_approval: 'amber', proposed: 'amber', approved: 'blue',
  sent: 'violet', confirmed: 'green', dispatched: 'blue', out_for_delivery: 'blue', delivered: 'green',
  fulfilled: 'green', declined: 'red', rejected: 'red', cancelled: 'slate', timeout: 'red',
  partially_received: 'blue', received: 'green', closed: 'slate',
  urgent: 'red', high: 'amber', medium: 'slate', low: 'slate',
};

/** dark: for use on the dark board. */
export function StatusBadge({ status, label, tone, dark }) {
  if (!status && !label) return null;
  const [pill, dot] = BADGE_TONES[tone || STATUS_TONES[status] || 'slate'];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${dark ? 'bg-white/15 text-white' : pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot} ${dark ? 'ring-1 ring-white/60' : ''}`} aria-hidden="true" />
      {label || String(status).replace(/_/g, ' ')}
    </span>
  );
}

export function Button({ variant = 'secondary', busy, children, className = '', ...props }) {
  const styles = {
    primary: 'bg-gradient-to-r from-iris-600 to-iris-500 text-white hover:from-iris-700 hover:to-iris-600 border-transparent',
    secondary: 'bg-white text-ink-800 hover:bg-iris-50 hover:border-iris-200 border-ink-200',
    danger: 'bg-white text-rose-700 hover:bg-rose-50 border-rose-200',
    success: 'bg-emerald-700 text-white hover:bg-emerald-800 border-transparent',
    white: 'bg-white text-ink-900 hover:bg-iris-50 border-transparent',
    glass: 'bg-white/10 text-white hover:bg-white/20 border-white/25',
  };
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-full border transition disabled:opacity-50 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
    >
      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

/** Right-side drawer. One job per drawer; closes on Esc. */
export function Drawer({ open, title, subtitle, onClose, children, footer, width = 'max-w-xl' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 !m-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink-900/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative w-full ${width} h-full bg-[#f1f0fb] sm:rounded-l-[30px] overflow-hidden shadow-2xl flex flex-col slide-in`}>
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-6 pb-4">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold tracking-tight text-ink-900 leading-tight">{title}</h2>
            {subtitle && <div className="text-sm text-ink-500 mt-2">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} className="grid place-items-center w-10 h-10 flex-shrink-0 rounded-full bg-white text-ink-600 hover:text-ink-900" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 pb-6">{children}</div>
        {footer && <div className="px-5 sm:px-6 py-4 bg-white flex flex-wrap gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, error, hint, children, required }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-semibold text-ink-700 mb-1.5">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-ink-500 mt-1">{hint}</span>}
      {error && <span className="block text-xs text-rose-600 mt-1">{Array.isArray(error) ? error[0] : error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full px-4 py-2.5 text-sm text-ink-900 placeholder:text-ink-500 border border-ink-200 rounded-2xl bg-white hover:border-iris-300 focus:outline-none focus:border-iris-500 focus:ring-4 focus:ring-iris-100 disabled:bg-ink-50 transition-shadow';

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <div className="flex gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3">
      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function Notice({ tone = 'amber', children }) {
  const tones = {
    amber: 'text-amber-900 bg-amber-50 border-amber-200',
    blue: 'text-iris-900 bg-iris-50 border-iris-200',
    green: 'text-emerald-900 bg-emerald-50 border-emerald-200',
  };
  return <div className={`text-sm border rounded-2xl px-4 py-3 ${tones[tone]}`}>{children}</div>;
}

/** Loading / offline / error / empty handling around a list. */
export function LoadState({ loading, error, offline, empty, emptyTitle, emptyText, dark, children }) {
  if (offline) {
    return (
      <EmptyBlock dark={dark} icon={CloudOff} title="Not available here yet" text="This needs the procurement backend, which isn't connected to this site." />
    );
  }
  if (error) return <div className="p-4"><ErrorNote>{error}</ErrorNote></div>;
  if (loading && empty) return <Skeleton dark={dark} />;
  if (empty) return <EmptyBlock dark={dark} icon={Inbox} title={emptyTitle} text={emptyText} />;
  return children;
}

function Skeleton({ dark }) {
  return (
    <div className="p-4 space-y-2 motion-safe:animate-pulse" role="status" aria-label="Loading">
      {[0, 1, 2, 3].map(i => <div key={i} className={`h-14 rounded-[20px] ${dark ? 'bg-white/[0.06]' : 'bg-ink-100'}`} />)}
    </div>
  );
}

export function EmptyBlock({ icon: Icon, title, text, action, dark }) {
  return (
    <div className="px-6 py-12 text-center">
      {Icon && <span className={`grid place-items-center w-14 h-14 rounded-[20px] mx-auto mb-4 ${dark ? 'bg-white/10 text-iris-300' : 'bg-iris-50 text-iris-600'}`}><Icon className="w-6 h-6" /></span>}
      <p className={`text-lg font-bold ${dark ? 'text-white' : 'text-ink-900'}`}>{title}</p>
      {text && <p className={`mt-1 max-w-md mx-auto ${dark ? 'text-ink-300' : 'text-ink-500'}`}>{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Selling price of an item master product; new items have none until the Inventory owner sets it. */
export function SellingPrice({ product }) {
  return product.selling_price == null ? <StatusBadge tone="amber" label="Selling price not set" /> : inr(product.selling_price);
}

/** item_master status. New items start inactive, until the Inventory owner has priced them. */
export function ItemStatus({ product }) {
  if (product.status !== 'inactive') return product.status || 'active';
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusBadge tone="slate" label="inactive" />
      <span className="text-ink-600">Activate after selling price is set</span>
    </span>
  );
}

/** Label/value rows inside drawers. */
export function DetailList({ items }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-2.5 text-sm">
      {items.filter(Boolean).map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-ink-500">{k}</dt>
          <dd className="col-span-2 font-medium text-ink-900 break-words">{v ?? '—'}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export function Section({ id, title, action, children }) {
  return (
    <section id={id} className="mt-3 first:mt-0 scroll-mt-4 rounded-3xl bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-bold text-ink-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Clickable table rows that open a drawer. */
export function Table({ columns, rows, rowKey, onRowClick, dim }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-500 border-b border-ink-100">
            {columns.map(c => (
              <th key={c.key} className={`px-5 py-3 font-semibold ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className={dim ? 'opacity-50' : ''}>
          {rows.map(r => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`border-b border-ink-100 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-iris-50' : ''}`}
            >
              {columns.map(c => (
                <td key={c.key} className={`px-5 py-3 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Card({ title, subtitle, actions, children }) {
  return (
    <div className="rise bg-white rounded-[26px] overflow-hidden">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            {title && <h2 className="text-lg font-bold text-ink-900">{title}</h2>}
            {subtitle && <p className="text-sm text-ink-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
