import React from 'react';
import { Notice, Section, StatusBadge } from './ui';
import { date, inr, num } from '../utils/format';

// Results come from the Accounts / Invoices module; procurement only shows them.
const INVOICE = {
  matched: ['green', 'matches'],
  mismatch: ['red', "doesn't match"],
  needs_review: ['amber', 'needs review'],
  not_matched: ['slate', 'not checked yet'],
};
const LINE = {
  matched: ['green', 'matches'],
  qty_mismatch: ['red', 'wrong quantity'],
  rate_mismatch: ['red', 'wrong price'],
  not_on_po: ['red', 'not on this PO'],
  not_received: ['red', 'not received'],
  not_matched: ['slate', 'not checked yet'],
};
const PAYMENT = { processing: 'not ready to pay', pending: 'waiting for payment', paid: 'paid' };

function Match({ of: kinds, status, prefix = '' }) {
  const [tone, label] = kinds[status] || ['slate', String(status).replace(/_/g, ' ')];
  return <StatusBadge tone={tone} label={prefix + label} />;
}

/** For lists: only speaks up when someone has to look. */
export function InvoiceBadge({ status }) {
  return status === 'mismatch' || status === 'needs_review' ? <Match of={INVOICE} status={status} prefix="invoice " /> : null;
}

/** Ordered ↔ received ↔ billed, per invoice of this PO. */
export default function InvoiceSection({ invoices = [] }) {
  return (
    <Section title="Invoice">
      {invoices.length === 0 ? (
        <p className="text-sm text-slate-500">No invoice for this order yet. It shows here once Accounts links one.</p>
      ) : (
        <div className="space-y-3">
          {invoices.map(i => (
            <div key={i.id} className="border border-slate-200 rounded-lg p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-900">{i.number || 'No invoice number'}</span>
                <span className="inline-flex gap-1.5">
                  <Match of={INVOICE} status={i.match_status} />
                  <StatusBadge tone={i.payment_status === 'paid' ? 'green' : 'slate'} label={PAYMENT[i.payment_status] || i.payment_status} />
                </span>
              </div>
              <p className="text-slate-600 mt-1">
                {inr(i.total)} · dated {date(i.date)}{i.due_date && ` · due ${date(i.due_date)}`}
              </p>
              {i.match_note && <div className="mt-2"><Notice>{i.match_note}</Notice></div>}
              {i.lines.length > 0 && (
                <div className="overflow-x-auto mt-2">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200">
                        <th className="py-1.5 pr-2 text-left font-medium">Item</th>
                        <th className="py-1.5 px-2 text-right font-medium">Ordered</th>
                        <th className="py-1.5 px-2 text-right font-medium">Received</th>
                        <th className="py-1.5 px-2 text-right font-medium">Billed</th>
                        <th className="py-1.5 pl-2 text-left font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {i.lines.map(l => (
                        <tr key={l.id} className="border-b border-slate-100 last:border-0 align-top">
                          <td className="py-1.5 pr-2 text-slate-900">{l.item || '—'}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">{l.ordered_quantity == null ? '—' : `${num(l.ordered_quantity)} × ${inr(l.ordered_rate)}`}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums">{num(l.received_quantity)}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">{num(l.billed_quantity)} × {inr(l.billed_rate)}</td>
                          <td className="py-1.5 pl-2">
                            <Match of={LINE} status={l.match_status} />
                            {l.match_note && <p className="text-slate-500 mt-0.5">{l.match_note}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
