import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Page, PageHead, Card, Toolbar, SearchBox, Select, Input, SortableTable, StatusBadge, Drawer, Section, Btn } from '../components/ui';
import { BackendOffline, Note, fmtDateTime, words } from '../components/states';
import { useActivity } from '../hooks/useOwnerData';
import { QueryState } from '../components/SalesBlocks';

// Audit & Activity Logs from GET /api/owner/activity: audit_log and activity_log together, newest first.
// Every filter (search, source, module, action, dates) is applied by the server, over the whole log, not just this page.

const PER_PAGE = 25;
const SOURCES = { audit_log: 'Audit log', activity_log: 'Activity log' };
const pretty = (v) => (v == null || (typeof v === 'object' && !Object.keys(v).length) ? '—' : JSON.stringify(v, null, 2));
const keepServerOrder = () => 0; // the server sorts newest first; the table must not re-sort this one page

const COLUMNS = [
  { key: 'at', label: 'Time', nowrap: true, sortable: false, render: (r) => fmtDateTime(r.at) },
  { key: 'user', label: 'User', sortable: false, render: (r) => r.user?.name || <span className="font-normal text-ink-400">System</span> },
  { key: 'action', label: 'Action', sortable: false, render: (r) => <StatusBadge tone="violet" label={words(r.action)} /> },
  { key: 'module', label: 'Module / record', sortable: false, render: (r) => <span>{words(r.module)} {r.record_id ? <span className="text-xs text-ink-400">{String(r.record_id).slice(0, 8)}</span> : null}</span> },
  { key: 'summary', label: 'Details', sortable: false, render: (r) => <span className="block max-w-[22rem] truncate text-ink-600">{r.summary || '—'}</span> },
  { key: 'source', label: 'Source', sortable: false, render: (r) => <StatusBadge tone="slate" label={SOURCES[r.source] || r.source} /> },
];

export default function AuditPage() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState({ q: '', module: '', action: '' });
  const [module, setModule] = useState('');
  const [action, setAction] = useState('');
  const [source, setSource] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => setDebounced({ q: q.trim(), module: module.trim(), action: action.trim() }), 400); return () => clearTimeout(t); }, [q, module, action]);
  const badRange = Boolean(from && to && to < from);
  useEffect(() => { setPage(1); }, [debounced, source, from, to]);

  const log = useActivity({
    q: debounced.q || undefined, module: debounced.module || undefined, action: debounced.action || undefined,
    source: source || undefined, from: badRange ? undefined : from || undefined, to: badRange ? undefined : to || undefined,
    page, per_page: PER_PAGE,
  });
  const rows = log.data?.data || [];
  const meta = log.data?.meta;
  const filtered = Boolean(debounced.q || debounced.module || debounced.action || source || from || to);

  return (
    <Page>
      <PageHead title="Audit & Activity Logs" sub="A read-only record of what was done, by whom and when." />
      {log.offline && <BackendOffline />}

      <Toolbar>
        <SearchBox className="w-full sm:w-64" placeholder="Search user, action or details" aria-label="Search the whole log" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Filter by source" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">All sources</option>
          {Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Input aria-label="Filter by module" placeholder="Module, e.g. purchase_order" value={module} onChange={(e) => setModule(e.target.value)} className="w-52" />
        <Input aria-label="Filter by action" placeholder="Action, e.g. APPROVE" value={action} onChange={(e) => setAction(e.target.value)} className="w-44" />
        <label className="flex items-center gap-2 text-xs font-semibold text-ink-600">From <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="!py-2" /></label>
        <label className="flex items-center gap-2 text-xs font-semibold text-ink-600">To <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="!py-2" /></label>
      </Toolbar>
      {badRange && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">The "To" date is before the "From" date, so the dates are ignored until you fix them.</p>}

      <Card flush>
        {QueryState({ q: log, what: 'the log' }) || (
          <SortableTable columns={COLUMNS} rows={rows} sort={{ key: 'at', dir: 'desc' }} onSort={() => {}} onRowClick={setOpen} rowKey={(r) => `${r.source}-${r.id}`}
            empty={filtered ? 'No log entries match these filters.' : 'The log is empty.'} />
        )}
        {meta && (
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
            <span>Page {meta.current_page} of {meta.last_page} · {meta.total} entries</span>
            <span className="flex gap-2">
              <Btn disabled={meta.current_page <= 1} onClick={() => setPage((n) => n - 1)} aria-label="Previous page"><ChevronLeft className="h-3.5 w-3.5" /> Prev</Btn>
              <Btn disabled={meta.current_page >= meta.last_page} onClick={() => setPage((n) => n + 1)} aria-label="Next page">Next <ChevronRight className="h-3.5 w-3.5" /></Btn>
            </span>
          </div>
        )}
      </Card>
      <Note>Shows the ERP's audit log and activity log together, newest first. Module and action must match exactly (for example purchase_order, APPROVE); the search box looks inside action, module, user and details. Times are shown in your local time. Entries cannot be edited or deleted here.</Note>

      <Drawer open={Boolean(open)} title={open ? words(open.action) : ''} subtitle={open ? `${words(open.module)} · ${fmtDateTime(open.at)}` : ''} onClose={() => setOpen(null)} width="max-w-xl"
        footer={<Btn variant="outline" onClick={() => setOpen(null)}>Close</Btn>}>
        {open && (
          <>
            <Section title="Who and what">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div><dt className="text-xs text-ink-500">User</dt><dd className="font-semibold">{open.user?.name || 'System'}</dd></div>
                <div><dt className="text-xs text-ink-500">Source</dt><dd className="font-semibold">{SOURCES[open.source] || open.source}</dd></div>
                <div className="col-span-2"><dt className="text-xs text-ink-500">Record</dt><dd className="break-all font-semibold">{open.record_id || '—'}</dd></div>
                {open.summary && <div className="col-span-2"><dt className="text-xs text-ink-500">Details</dt><dd className="font-semibold">{open.summary}</dd></div>}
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
