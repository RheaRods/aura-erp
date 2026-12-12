import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Page, PageHead, Card, Toolbar, SearchBox, Select, Input, SortableTable, StatusBadge, Drawer, Section, Btn } from '../ui';
import { BackendOffline, Note, fmtDateTime, words } from '../states';
import { useAudit, countBy } from '../live';
import { ActivityBars } from '../live-charts';
import { CountDonut } from '../live-charts';

// Mirrors AuditLog::ENTITY_TYPES in the Laravel procurement module (the only entity types the audit endpoint returns).
const ENTITY_TYPES = ['procurement_request', 'purchase_order', 'vendor', 'goods_receipt', 'vendor_evaluation', 'procurement_shortlist', 'po_dispatch_attempt', 'vendor_response'];
const HIDE = ['id', 'created_at', 'updated_at', 'procurement_request_id'];

const detailOf = (r) => {
  const v = r.new_values && typeof r.new_values === 'object' ? r.new_values : {};
  const parts = Object.entries(v).filter(([k, x]) => !HIDE.includes(k) && x != null && typeof x !== 'object').slice(0, 3);
  return parts.length ? parts.map(([k, x]) => `${words(k)}: ${String(x).slice(0, 40)}`).join(' · ') : '—';
};
const pretty = (v) => (v == null ? '—' : JSON.stringify(v, null, 2));

export default function AuditPage() {
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState({ key: 'created_at', dir: 'desc' });
  const [open, setOpen] = useState(null);

  const query = { per_page: 25, page, ...(entity ? { entity_type: entity } : {}), ...(action.trim() ? { action: action.trim() } : {}) };
  const audit = useAudit(query);
  const recent = useAudit({ per_page: 100 });   // for the charts: the latest 100 entries, whatever the table filters are
  const rows = audit.data?.data || [];
  const meta = audit.data?.meta;

  const shown = useMemo(() => rows.filter((r) => {
    const t = new Date(r.created_at).getTime();
    if (from && t < new Date(from + 'T00:00:00').getTime()) return false;
    if (to && t > new Date(to + 'T23:59:59').getTime()) return false;
    const hay = `${r.user_name || ''} ${r.action} ${r.entity_type} ${detailOf(r)}`.toLowerCase();
    return !q.trim() || hay.includes(q.trim().toLowerCase());
  }), [rows, q, from, to]);

  const columns = [
    { key: 'created_at', label: 'Time', nowrap: true, value: (r) => new Date(r.created_at).getTime(), render: (r) => fmtDateTime(r.created_at) },
    { key: 'user_name', label: 'User', value: (r) => r.user_name || '', render: (r) => r.user_name || <span className="font-normal text-ink-400">System</span> },
    { key: 'action', label: 'Action', render: (r) => <StatusBadge tone="violet" label={words(r.action)} /> },
    { key: 'entity_type', label: 'Module / record', value: (r) => r.entity_type, render: (r) => <span>{words(r.entity_type)} <span className="text-xs text-ink-400">{String(r.entity_id || '').slice(0, 8)}</span></span> },
    { key: 'details', label: 'Details', sortable: false, render: (r) => <span className="block max-w-[22rem] truncate text-ink-600">{detailOf(r)}</span> },
  ];
  const reset = (fn) => (v) => { fn(v); setPage(1); };

  return (
    <Page>
      <PageHead title="Audit & Activity Logs" sub="A read-only record of what was done, by whom and when." />
      {audit.offline && <BackendOffline />}

      {recent.data && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2" title="Entries per day" action={<span className="text-xs text-ink-500">latest {recent.data.data.length} entries</span>}><ActivityBars rows={recent.data.data} /></Card>
          <Card title="What was done"><CountDonut items={countBy(recent.data.data, 'action')} centerLabel="entries" colored={false} stack /></Card>
        </div>
      )}

      <Toolbar>
        <SearchBox className="w-full sm:w-64" placeholder="Search user, action or details" aria-label="Search this page of the log" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Filter by module" value={entity} onChange={(e) => reset(setEntity)(e.target.value)}>
          <option value="">All modules</option>
          {ENTITY_TYPES.map((t) => <option key={t} value={t}>{words(t)}</option>)}
        </Select>
        <Input aria-label="Filter by action" placeholder="Action, e.g. APPROVE" value={action} onChange={(e) => reset(setAction)(e.target.value)} className="w-44" />
        <label className="flex items-center gap-2 text-xs font-semibold text-ink-600">From <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="!py-2" /></label>
        <label className="flex items-center gap-2 text-xs font-semibold text-ink-600">To <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="!py-2" /></label>
      </Toolbar>

      <Card flush>
        {audit.loading && !audit.data ? <p className="px-6 py-10 text-center text-sm text-ink-500" role="status">Loading the log…</p>
          : audit.error && !audit.offline ? <p role="alert" className="px-6 py-10 text-center text-sm text-rose-600">{audit.error}</p>
          : audit.offline ? <p className="px-6 py-10 text-center text-sm text-ink-500">The log appears here once the backend is connected.</p>
          : <SortableTable columns={columns} rows={shown} sort={sort} onSort={setSort} onRowClick={setOpen} rowKey={(r) => r.id}
              empty={rows.length ? 'Nothing on this page matches your search or dates.' : 'No audit entries match these filters.'} />}
        {meta && (
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
            <span>Page {meta.current_page} of {meta.last_page} · {meta.total} entries</span>
            <span className="flex gap-2">
              <Btn disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /> Prev</Btn>
              <Btn disabled={page >= meta.last_page} onClick={() => setPage(page + 1)} aria-label="Next page">Next <ChevronRight className="h-3.5 w-3.5" /></Btn>
            </span>
          </div>
        )}
      </Card>
      <Note>Shows the procurement audit trail only (requests, purchase orders, shortlists, suppliers' replies, receipts). Module and action are filtered by the server; the search box and dates filter the page you are on. Sales, stock, finance and user activity are not exposed to this console yet, so none is shown. Entries cannot be edited or deleted.</Note>

      <Drawer open={Boolean(open)} title={open ? words(open.action) : ''} subtitle={open ? `${words(open.entity_type)} · ${fmtDateTime(open.created_at)}` : ''} onClose={() => setOpen(null)} width="max-w-xl"
        footer={<Btn variant="outline" onClick={() => setOpen(null)}>Close</Btn>}>
        {open && (
          <>
            <Section title="Who and what">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div><dt className="text-xs text-ink-500">User</dt><dd className="font-semibold">{open.user_name || 'System'}</dd></div>
                <div><dt className="text-xs text-ink-500">Record</dt><dd className="break-all font-semibold">{open.entity_id || '—'}</dd></div>
              </dl>
            </Section>
            <Section title="Before"><pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-ink-50 p-3 text-xs text-ink-700">{pretty(open.old_values)}</pre></Section>
            <Section title="After"><pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-ink-50 p-3 text-xs text-ink-700">{pretty(open.new_values)}</pre></Section>
          </>
        )}
      </Drawer>
    </Page>
  );
}
