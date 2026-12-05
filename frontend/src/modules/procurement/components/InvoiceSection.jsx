import React from 'react';
import { ScanLine } from 'lucide-react';
import { Button, Notice, Section, StatusBadge } from './ui';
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
const PAYMENT = {
  processing: ['slate', 'not ready to pay'],
  awaiting_approval: ['slate', 'waiting for approval'],
  approved: ['blue', 'approved to pay'],
  pending: ['slate', 'waiting for payment'],
  paid: ['green', 'paid'],
  rejected: ['slate', 'rejected by Accounts'],
};

function Match({ of: kinds, status, prefix = '' }) {
  const [tone, label] = kinds[status] || ['slate', String(status).replace(/_/g, ' ')];
  return <StatusBadge tone={tone} label={prefix + label} />;
}

/** For lists: only speaks up when someone has to look. */
export function InvoiceBadge({ status }) {
  return status === 'mismatch' || status === 'needs_review' ? <Match of={INVOICE} status={status} prefix="invoice " /> : null;
}

/** Ordered ↔ received ↔ billed, per invoice of this PO. */
export default function InvoiceSection({ invoices = [], onScan }) {
  const scan = onScan && <Button variant={invoices.length ? 'secondary' : 'primary'} onClick={onScan}><ScanLine className="w-4 h-4" /> Scan the bill</Button>;
  return (
    <Section title="Invoice" action={scan}>
      {invoices.length === 0 ? (
        <p className="text-sm text-ink-500">
          {onScan ? 'No bill for this order yet. Scan the supplier bill: Accounts checks it against this order and what you received.' : 'No invoice for this order yet. It shows here once Accounts links one.'}
        </p>
      ) : (
        <div className="space-y-3">
          {invoices.map(i => (
            <div key={i.id} className="border border-ink-200 rounded-2xl p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-ink-900">{i.number || 'No invoice number'}</span>
                <span className="inline-flex gap-1.5">
                  {i.payment_status !== 'rejected' && <Match of={INVOICE} status={i.match_status} />}
                  <Match of={PAYMENT} status={i.payment_status} />
                </span>
              </div>
              <p className="text-ink-600 mt-1">
                {inr(i.total)} · dated {date(i.date)}{i.due_date && ` · due ${date(i.due_date)}`}
              </p>
              {i.payment_status === 'rejected'
                ? <p className="mt-1 text-ink-600">You don't have to do anything. This bill won't be paid.{i.match_note && ` Accounts noted: ${i.match_note}`}</p>
                : i.match_note && <div className="mt-2"><Notice>{i.match_note}</Notice></div>}
              {i.lines.length > 0 && (
                <div className="overflow-x-auto mt-2">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-ink-500 border-b border-ink-200">
                        <th className="py-1.5 pr-2 text-left font-medium">Item</th>
                        <th className="py-1.5 px-2 text-right font-medium">Ordered</th>
                        <th className="py-1.5 px-2 text-right font-medium">Received</th>
                        <th className="py-1.5 px-2 text-right font-medium">Billed</th>
                        <th className="py-1.5 pl-2 text-left font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {i.lines.map(l => (
                        <tr key={l.id} className="border-b border-ink-100 last:border-0 align-top">
                          <td className="py-1.5 pr-2 text-ink-900">{l.item || '—'}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">{l.ordered_quantity == null ? '—' : `${num(l.ordered_quantity)} × ${inr(l.ordered_rate)}`}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums">{num(l.received_quantity)}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">{num(l.billed_quantity)} × {inr(l.billed_rate)}</td>
                          <td className="py-1.5 pl-2">
                            <Match of={LINE} status={l.match_status} />
                            {l.match_note && <p className="text-ink-500 mt-0.5">{l.match_note}</p>}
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
