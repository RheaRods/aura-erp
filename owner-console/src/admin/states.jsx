import React from 'react';
import { CloudOff, FlaskConical, Info, PlugZap } from 'lucide-react';

// Honest states: a number the backend cannot supply is shown as "not connected", never as a made-up value.

const Code = ({ children }) => <code className="rounded-lg bg-ink-100 px-2 py-0.5 text-[12px] font-semibold text-ink-700">{children}</code>;

/** A section whose data does not exist yet. `needs` = the endpoint(s) the backend teammate must add (see OWNER_API_CONTRACT.md). */
export function Unavailable({ title, why, needs = [], icon: Icon = PlugZap, compact = false }) {
  return (
    <div className={`rise rounded-[26px] bg-white ${compact ? 'p-4' : 'p-6'}`}>
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-2xl bg-iris-50 text-iris-600"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="text-base font-bold text-ink-900">{title}</p>
          {why && <p className="mt-1 text-sm text-ink-500">{why}</p>}
          {needs.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-500">
              <span className="font-semibold text-ink-700">Needs:</span>{needs.map((n) => <Code key={n}>{n}</Code>)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function BackendOffline() {
  return (
    <div className="rise rounded-[26px] bg-white p-6">
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-2xl bg-rose-50 text-rose-500"><CloudOff className="h-5 w-5" /></span>
        <div>
          <p className="text-base font-bold text-ink-900">The ERP backend is not reachable</p>
          <p className="mt-1 text-sm text-ink-500">
            This console shows live data only. Set <Code>VITE_API_URL</Code> in <Code>frontend/.env</Code> to the Laravel address and restart the dev server.
            Nothing below is a stand-in value.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Small "why is this missing" note that sits under a heading. */
export const Note = ({ children }) => (
  <p className="flex items-start gap-2 text-xs text-ink-500"><Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-iris-500" /><span>{children}</span></p>
);

export function DemoBanner() {
  return (
    <div role="note" className="mb-5 flex items-start gap-3 rounded-2xl bg-amber-100 px-4 py-3 text-sm text-amber-900">
      <FlaskConical className="mt-0.5 h-4 w-4 flex-shrink-0" />
      <p><b>Demo mode.</b> Sales, stock, finance, users and settings on these pages are sample figures, and changes are kept in this browser only. They are not ERP data and nothing is saved or paid.</p>
    </div>
  );
}

export const money = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
export const fmtDate = (v) => {
  if (!v) return '—';
  const d = new Date(String(v).length <= 10 ? v + 'T00:00:00' : v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
export const fmtDateTime = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
export const words = (s) => String(s ?? '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
