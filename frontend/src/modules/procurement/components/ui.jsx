import React, { useEffect } from 'react';
import { X, Loader2, AlertCircle, CloudOff } from 'lucide-react';
import { inr } from '../utils/format';

// Small shared UI kit for the Procurement module (Tailwind, matches the app shell).

const BADGE_TONES = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-50 text-blue-700',
  amber: 'bg-amber-50 text-amber-800',
  green: 'bg-emerald-50 text-emerald-700',
  red: 'bg-rose-50 text-rose-700',
  violet: 'bg-violet-50 text-violet-700',
};

// status -> tone, for request / PO / shortlist / attempt statuses
const STATUS_TONES = {
  draft: 'slate', pending: 'amber', pending_approval: 'amber', proposed: 'amber', approved: 'blue',
  sent: 'violet', confirmed: 'green', dispatched: 'blue', out_for_delivery: 'blue', delivered: 'green',
  fulfilled: 'green', declined: 'red', rejected: 'red', cancelled: 'slate', timeout: 'red',
  partially_received: 'blue', received: 'green', closed: 'slate',
  urgent: 'red', high: 'amber', medium: 'slate', low: 'slate',
};

export function StatusBadge({ status, label, tone }) {
  if (!status && !label) return null;
  const t = tone || STATUS_TONES[status] || 'slate';
  return (
    <span className={`inline-block text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${BADGE_TONES[t]}`}>
      {label || String(status).replace(/_/g, ' ')}
    </span>
  );
}

export function Button({ variant = 'secondary', busy, children, className = '', ...props }) {
  const styles = {
    primary: 'bg-slate-900 text-white hover:bg-slate-800 border-slate-900',
    secondary: 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300',
    danger: 'bg-white text-rose-700 hover:bg-rose-50 border-rose-300',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600',
  };
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border transition disabled:opacity-50 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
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
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <div className={`relative w-full ${width} h-full bg-white shadow-xl flex flex-col`}>
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">{title}</h2>
            {subtitle && <div className="text-xs text-slate-500 mt-0.5">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded text-slate-400 hover:text-slate-700" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, error, hint, children, required }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 mb-1">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-400 mt-1">{hint}</span>}
      {error && <span className="block text-xs text-rose-600 mt-1">{Array.isArray(error) ? error[0] : error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50';

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <div className="flex gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function Notice({ tone = 'amber', children }) {
  const tones = {
    amber: 'text-amber-900 bg-amber-50 border-amber-200',
    blue: 'text-blue-900 bg-blue-50 border-blue-200',
    green: 'text-emerald-900 bg-emerald-50 border-emerald-200',
  };
  return <div className={`text-sm border rounded-lg px-3 py-2 ${tones[tone]}`}>{children}</div>;
}

/** Loading / offline / error / empty handling around a list. */
export function LoadState({ loading, error, offline, empty, emptyTitle, emptyText, children }) {
  if (offline) {
    return (
      <EmptyBlock icon={CloudOff} title="Not available here yet" text="This needs the procurement backend, which isn't connected to this site." />
    );
  }
  if (error) return <div className="p-4"><ErrorNote>{error}</ErrorNote></div>;
  if (loading && empty) return <div className="px-4 py-10 text-center text-sm text-slate-400">Loading…</div>;
  if (empty) return <EmptyBlock title={emptyTitle} text={emptyText} />;
  return children;
}

export function EmptyBlock({ icon: Icon, title, text, action }) {
  return (
    <div className="px-6 py-12 text-center">
      {Icon && <Icon className="w-8 h-8 text-slate-300 mx-auto mb-3" />}
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {text && <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Label/value rows inside drawers. */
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
      <span className="text-slate-600">Activate after selling price is set</span>
    </span>
  );
}

export function DetailList({ items }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
      {items.filter(Boolean).map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-500">{k}</dt>
          <dd className="col-span-2 text-slate-900 break-words">{v ?? '—'}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export function Section({ title, action, children }) {
  return (
    <section className="mt-6 first:mt-0">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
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
          <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
            {columns.map(c => (
              <th key={c.key} className={`px-4 py-2.5 font-medium ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className={dim ? 'opacity-50' : ''}>
          {rows.map(r => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`border-b border-slate-100 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-slate-50' : ''}`}
            >
              {columns.map(c => (
                <td key={c.key} className={`px-4 py-2.5 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>{c.render(r)}</td>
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
    <div className="bg-white border border-slate-200 rounded-lg">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
