import React, { useState } from 'react';
import { FileText, FileWarning, Hourglass, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Page, PageHead, Card, Kpi, KpiGrid, Toolbar, Pills, SortableTable, StatusPill, Drawer, Section, Btn } from '../components/ui';
import { Unavailable, BackendOffline, Note, money, fmtDate } from '../components/states';
import { useApi } from '@/modules/procurement/hooks/useApi';
import { loadSupplierInvoices, INVOICE_ATTENTION, INVOICE_PO_CAP, sum, countBy } from '../hooks/useOwnerData';
import { CountDonut, DueBars } from '../components/live-charts';

const FILTERS = [['all', 'All'], ['attention', 'Need checking'], ['unpaid', 'Awaiting payment'], ['paid', 'Paid']];
const UNPAID = ['processing', 'pending'];

const COLUMNS = [
  { key: 'number', label: 'Invoice', nowrap: true, value: (i) => i.number || '' , render: (i) => i.number || '(no number)' },
  { key: 'supplier', label: 'Supplier' },
  { key: 'po_number', label: 'Purchase order' },
  { key: 'date', label: 'Invoice date', render: (i) => fmtDate(i.date) },
  { key: 'due_date', label: 'Due date', render: (i) => fmtDate(i.due_date) },
  { key: 'total', label: 'Total', align: 'right', render: (i) => money(i.total) },
  { key: 'match_status', label: 'Bill check', render: (i) => <StatusPill status={i.match_status} /> },
  { key: 'payment_status', label: 'Payment', render: (i) => <StatusPill status={i.payment_status} /> },
];

export default function FinancePage({ onNavigate }) {
  const inv = useApi((o) => loadSupplierInvoices(o), []);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState({ key: 'due_date', dir: 'asc' });
  const [open, setOpen] = useState(null);

  const all = inv.data?.invoices || [];
  const shown = all.filter((i) => filter === 'all' || (filter === 'attention' ? INVOICE_ATTENTION.includes(i.match_status) && i.payment_status !== 'rejected'
    : filter === 'unpaid' ? UNPAID.includes(i.payment_status) : i.payment_status === 'paid'));
  const unpaid = all.filter((i) => UNPAID.includes(i.payment_status));

  return (
    <Page>
      <PageHead title="Finance & Payables" sub="Supplier invoices and their match against what was ordered and received." />
      {inv.offline && <BackendOffline />}

      <div role="note" className="flex items-start gap-3 rounded-2xl bg-iris-100 px-4 py-3 text-sm text-iris-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0" />
        <p><b>Payments are not executed from this console.</b> Invoice status is shown as recorded by the Accounts module. Paying an invoice needs a human approval in the ERP, and that approval step is not connected here yet.</p>
      </div>

      {inv.loading && !inv.data ? <p className="py-10 text-center text-sm text-ink-500" role="status">Loading supplier invoices…</p>
        : inv.error && !inv.offline ? <p role="alert" className="py-10 text-center text-sm text-rose-600">{inv.error}</p>
        : inv.data && (
          <>
            <KpiGrid cols={4}>
              <Kpi label="Supplier invoices" value={all.length} icon={FileText} tone="blue" note="linked to purchase orders" />
              <Kpi label="Need checking" value={all.filter((i) => INVOICE_ATTENTION.includes(i.match_status) && i.payment_status !== 'rejected').length} icon={FileWarning} tone="rose" note="mismatch or review" />
              <Kpi label="Awaiting payment" value={money(sum(unpaid, (i) => i.total))} icon={Hourglass} tone="amber" note={`${unpaid.length} invoice${unpaid.length === 1 ? '' : 's'}`} />
              <Kpi label="Marked paid" value={all.filter((i) => i.payment_status === 'paid').length} icon={CheckCircle2} tone="emerald" note="recorded by Accounts" />
            </KpiGrid>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <Card title="Unpaid invoices by due week" action={<span className="text-xs text-ink-500">red = already past due</span>}><DueBars invoices={all} /></Card>
              <Card title="Payment status"><CountDonut items={countBy(all, 'payment_status')} centerLabel="invoices" stack /></Card>
              <Card title="Bill check result"><CountDonut items={countBy(all, 'match_status')} centerLabel="invoices" stack /></Card>
            </div>

            <Toolbar><Pills label="Filter invoices" value={filter} onChange={setFilter} options={FILTERS.map(([value, label]) => ({ value, label }))} /></Toolbar>
            <Card flush>
              <SortableTable columns={COLUMNS} rows={shown} sort={sort} onSort={setSort} onRowClick={setOpen} rowKey={(i) => `${i.po_id}-${i.id}`}
                empty={all.length ? 'No invoices match this filter.' : 'No supplier invoices are linked to purchase orders yet.'} />
            </Card>
            <Note>
              Invoices are read from purchase orders that have been confirmed or delivered ({inv.data.posWithInvoice} order{inv.data.posWithInvoice === 1 ? '' : 's'} with an invoice
              {inv.data.capped ? `; the first ${INVOICE_PO_CAP} are loaded` : ''}{inv.data.failed ? `; ${inv.data.failed} could not be loaded` : ''}). Click an invoice for its line-by-line check.
            </Note>
          </>
        )}

      <Unavailable compact title="Revenue, expenses, profit and cash flow"
        why="There is no operating-expenses or payroll table, and sales rows carry no cost, so net profit cannot be calculated honestly. Nothing is estimated here."
        needs={['GET /api/owner/sales/summary', 'a decision on where expenses are stored']} />

      <Drawer open={Boolean(open)} title={open ? `Invoice ${open.number || ''}` : ''} subtitle={open ? `${open.supplier} · ${open.po_number}` : ''} onClose={() => setOpen(null)} width="max-w-xl"
        footer={<><Btn variant="outline" onClick={() => setOpen(null)}>Close</Btn>{open && <Btn variant="primary" onClick={() => { onNavigate('procurement', { tab: 'deliveries' }); }}>Open in Procurement</Btn>}</>}>
        {open && (
          <>
            <Section title="Invoice">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div><dt className="text-xs text-ink-500">Invoice date</dt><dd className="font-semibold">{fmtDate(open.date)}</dd></div>
                <div><dt className="text-xs text-ink-500">Due date</dt><dd className="font-semibold">{fmtDate(open.due_date)}</dd></div>
                <div><dt className="text-xs text-ink-500">Total</dt><dd className="font-semibold">{money(open.total)}</dd></div>
                <div><dt className="text-xs text-ink-500">Payment</dt><dd><StatusPill status={open.payment_status} /></dd></div>
                <div><dt className="text-xs text-ink-500">Bill check</dt><dd><StatusPill status={open.match_status} /></dd></div>
              </dl>
              {open.match_note && <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{open.match_note}</p>}
            </Section>
            <Section title="Lines">
              {(open.lines || []).length === 0 ? <p className="text-sm text-ink-500">No line detail was recorded for this invoice.</p> : (
                <div className="space-y-2">
                  {open.lines.map((l) => (
                    <div key={l.id} className="rounded-2xl bg-ink-50 p-3 text-sm">
                      <div className="flex items-start justify-between gap-2"><b className="text-ink-900">{l.item || 'Item'}</b><StatusPill status={l.match_status} /></div>
                      <p className="mt-1 text-xs text-ink-500">Billed {l.billed_quantity ?? '—'} × {money(l.billed_rate)} · Ordered {l.ordered_quantity ?? '—'} × {money(l.ordered_rate)} · Received {l.received_quantity ?? '—'}</p>
                      {l.match_note && <p className="mt-1 text-xs text-amber-800">{l.match_note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </>
        )}
      </Drawer>
    </Page>
  );
}
