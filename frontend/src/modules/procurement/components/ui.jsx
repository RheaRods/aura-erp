import React, { useEffect } from 'react';
import { X, Loader2, AlertCircle, CloudOff, Inbox } from 'lucide-react';
import { inr } from '../utils/format';

// Small shared UI kit for the Procurement module (Tailwind, matches the app shell).

const BADGE_TONES = {
  slate: 'bg-slate-400', blue: 'bg-blue-600', amber: 'bg-yellow-400', green: 'bg-emerald-500', red: 'bg-rose-600', violet: 'bg-indigo-400',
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
  return (
    <span className="lbl inline-flex items-center gap-1.5 border border-slate-900 bg-white text-slate-900 text-[11px] leading-4 px-1.5 py-px whitespace-nowrap">
      <span className={`w-2 h-2 ${BADGE_TONES[tone || STATUS_TONES[status] || 'slate']}`} aria-hidden="true" />
      {label || String(status).replace(/_/g, ' ')}
    </span>
  );
}

export function Button({ variant = 'secondary', busy, children, className = '', ...props }) {
  const styles = {
    primary: 'bg-slate-900 text-white hover:bg-blue-600 border-slate-900',
    secondary: 'bg-white text-slate-900 hover:bg-yellow-300 border-slate-900',
    danger: 'bg-white text-rose-700 hover:bg-rose-600 hover:text-white border-rose-700',
    success: 'bg-blue-600 text-white hover:bg-slate-900 border-slate-900',
    onDark: 'bg-transparent text-white hover:bg-white hover:text-slate-900 border-white',
  };
  return (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      className={`lbl inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm border transition-colors disabled:opacity-50 disabled:pointer-events-none ${styles[variant]} ${className}`}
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
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className={`relative w-full ${width} h-full bg-white border-l border-slate-900 flex flex-col slide-in`}>
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-5 border-b border-slate-900">
          <div className="min-w-0">
            <h2 className="disp text-4xl">{title}</h2>
            {subtitle && <div className="text-sm text-slate-600 mt-2">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} className="grid place-items-center w-10 h-10 flex-shrink-0 border border-slate-900 hover:bg-yellow-300" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">{children}</div>
        {footer && <div className="px-4 sm:px-6 py-4 border-t border-slate-900 bg-white flex flex-wrap gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, error, hint, children, required }) {
  return (
    <label className="block">
      <span className="lbl block text-[13px] mb-1.5">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-600 mt-1">{hint}</span>}
      {error && <span className="block text-xs text-rose-600 mt-1">{Array.isArray(error) ? error[0] : error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 border border-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100';

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <div className="flex gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-700 px-3 py-2.5">
      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function Notice({ tone = 'amber', children }) {
  const tones = { amber: 'bg-yellow-300', blue: 'bg-blue-600', green: 'bg-emerald-500' };
  return (
    <div className="flex border border-slate-900 bg-white text-sm text-slate-900">
      <span className={`w-3 flex-shrink-0 border-r border-slate-900 ${tones[tone]}`} aria-hidden="true" />
      <div className="px-3 py-2.5">{children}</div>
    </div>
  );
}

/** Loading / offline / error / empty handling around a list. */
export function LoadState({ loading, error, offline, empty, emptyTitle, emptyText, children }) {
  if (offline) {
    return (
      <EmptyBlock icon={CloudOff} title="Not available here yet" text="This needs the procurement backend, which isn't connected to this site." />
    );
  }
  if (error) return <div className="p-4"><ErrorNote>{error}</ErrorNote></div>;
  if (loading && empty) return <Skeleton />;
  if (empty) return <EmptyBlock icon={Inbox} title={emptyTitle} text={emptyText} />;
  return children;
}

function Skeleton() {
  return (
    <div className="p-4 space-y-2 motion-safe:animate-pulse" role="status" aria-label="Loading">
      {[0, 1, 2, 3].map(i => <div key={i} className="h-12 bg-slate-200" />)}
    </div>
  );
}

export function EmptyBlock({ icon: Icon, title, text, action }) {
  return (
    <div className="px-6 py-14 text-center">
      {Icon && <Icon className="w-8 h-8 mx-auto mb-4" />}
      <p className="disp text-4xl">{title}</p>
      {text && <p className="mt-3 max-w-md mx-auto text-slate-600">{text}</p>}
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
      <span className="text-slate-600">Activate after selling price is set</span>
    </span>
  );
}

/** Label/value rows inside drawers. */
export function DetailList({ items }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 gap-y-2.5 text-sm">
      {items.filter(Boolean).map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-slate-600">{k}</dt>
          <dd className="col-span-2 font-medium text-slate-900 break-words">{v ?? '—'}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export function Section({ title, action, children }) {
  return (
    <section className="mt-6 pt-6 border-t border-slate-900 first:mt-0 first:pt-0 first:border-t-0">
      <div className="flex items-center justify-between mb-3">
        <h3 className="disp text-2xl">{title}</h3>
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
          <tr className="lbl text-left text-xs border-b border-slate-900">
            {columns.map(c => (
              <th key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody className={dim ? 'opacity-50' : ''}>
          {rows.map(r => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`border-b border-slate-300 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-yellow-300' : ''}`}
            >
              {columns.map(c => (
                <td key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>{c.render(r)}</td>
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
    <div className="bg-white border border-slate-900">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 border-b border-slate-900">
          <div>
            {title && <h2 className="disp text-2xl">{title}</h2>}
            {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
