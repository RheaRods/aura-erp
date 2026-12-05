import React, { useState } from 'react';
import { Plus, PackageSearch, CalendarDays, Flame, Sparkles } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi } from '../../hooks/useApi';
import { useStatusList } from '../../hooks/useStatusList';
import { Card, Button, StatusBadge, LoadState } from '../../components/ui';
import { Avatar, Bars, Board, FilterPills, Journey, PageHead, PanelButton, PanelFoot, PanelHead, Shelf, Split, StatCard, StatRow, Tiles } from '../../components/board';
import RequestDrawer from '../../components/RequestDrawer';
import CreateRequestDrawer from '../../components/CreateRequestDrawer';
import MultiRequestDrawer from '../../components/MultiRequestDrawer';
import { daysUntil, dueText, num, shortDate } from '../../utils/format';

const STATUSES = ['', 'pending', 'approved', 'fulfilled', 'rejected', 'draft'];
const OPEN = ['draft', 'pending', 'approved'];
const STEPS = ['Requested', 'Pick suppliers', 'Order', 'In store'];
const STEP_AT = { draft: 0, pending: 1, approved: 2, fulfilled: 3 };
const NEXT = {
  draft: 'This request is still a draft.',
  pending: 'Next: pick the top 3 suppliers.',
  approved: 'Suppliers are approved. The order is on its way through.',
  fulfilled: 'Done. The goods have arrived.',
  rejected: 'This request was rejected.',
};

const nameOf = r => r.product?.product_name || r.product_name || r.title;
const unitOf = r => r.product?.unit_of_measure || r.unit_of_measure || '';

/** Requests: number cards, then the board with a status filter; "New request" opens the form. */
export default function RequestsTab({ goTo, focusId }) {
  const again = focusId?.orderAgain; // from a supplier's "Order again", or goods that were missing or damaged
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(Boolean(again));
  // what the form starts with: a forecast row, or something bought before
  const [prefill, setPrefill] = useState(again ? { ...again, request_type: 'reorder', priority: 'medium', reason: again.reason || `Order again from ${again.supplier_name}` } : null);

  const { list, rows, allRows, scope, count, reload } = useStatusList(
    (s, opts) => procurementApi.listRequests({ status: s || undefined, per_page: 50 }, opts),
    status,
  );
  const forecast = useApi(opts => procurementApi.listForecastItems(opts), []);
  const ideas = forecast.data?.data ?? [];
  const openForm = row => {
    setPrefill(row);
    setCreating(true);
  };

  const open = allRows.filter(r => OPEN.includes(r.status));
  const pending = allRows.filter(r => r.status === 'pending').length;
  const late = open.filter(r => daysUntil(r.required_date) < 0).length;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() + i);
    const value = open.filter(r => r.required_date && daysUntil(r.required_date) === i).length;
    return { label: day.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2), value, title: `${shortDate(day)}: ${value} needed` };
  });
  const by = (...p) => open.filter(r => p.includes(r.priority)).length;
  const ready = Boolean(list.data);

  return (
    <>
      <PageHead
        title="Requests"
        subtitle="What the store needs, and how far each one has come."
        actions={<Button variant="primary" onClick={() => openForm(null)} className="px-5 py-3"><Plus className="w-4 h-4" /> New request</Button>}
      />

      <StatRow>
        <StatCard label="Waiting for suppliers" icon={PackageSearch} tone="amber" value={ready ? pending : '–'} unit={pending === 1 ? 'request' : 'requests'} note={scope || (pending ? 'Gaps on the shelf to fill' : 'Every shelf is taken care of')}>
          <Shelf waiting={pending} />
        </StatCard>
        <StatCard label="Needed this week" icon={CalendarDays} value={ready ? week.reduce((s, d) => s + d.value, 0) : '–'} unit="open" note={late ? `${late} more past the date` : scope || 'None past the date'}>
          <Bars items={week} />
        </StatCard>
        <StatCard label="Urgent and high" icon={Flame} tone="red" value={ready ? by('urgent', 'high') : '–'} unit={`of ${open.length} open`} note={scope}>
          <Split
            parts={[
              { label: 'Urgent', value: by('urgent'), className: 'bg-rose-500' },
              { label: 'High', value: by('high'), className: 'bg-amber-400' },
              { label: 'Other', value: open.length - by('urgent', 'high'), className: 'bg-iris-300' },
            ]}
          />
        </StatCard>
        <StatCard label="Approved suggestions" icon={Sparkles} value={forecast.data ? ideas.length : '–'} unit={ideas.length === 1 ? 'suggestion' : 'suggestions'} note={ideas.length ? 'Turn one into a request' : 'Nothing new right now'}>
          <div className="flex items-end gap-2 px-5">
            {ideas.slice(0, 3).map((f, i) => (
              <button
                key={f.key}
                type="button"
                onClick={() => openForm(f)}
                title={f.product_name}
                className={`flex-1 min-w-0 text-left rounded-t-2xl px-3 pt-2.5 pb-3 text-xs font-semibold transition-transform hover:-translate-y-1 ${i === 0 ? 'bg-gradient-to-b from-iris-600 to-iris-500 text-white h-[4.5rem]' : 'bg-ink-100 text-ink-700 h-14'}`}
              >
                <span className="block truncate">{f.product_name || 'Idea'}</span>
                <span className="block font-medium">{num(f.quantity)} {f.unit_of_measure || ''}</span>
              </button>
            ))}
          </div>
        </StatCard>
      </StatRow>

      <Board
        title="All requests"
        filters={<FilterPills label="Filter by status" value={status} onChange={setStatus} options={STATUSES.map(s => ({ value: s, label: s || 'All', count: count(s) }))} />}
        list={list}
        rows={rows}
        rowKey={r => r.id}
        onOpen={r => setOpenId(r.id)}
        emptyTitle={status ? `No ${status} requests` : 'No requests yet'}
        emptyText="Create a request to top up a product, or to bring in a new one."
        row={r => ({
          name: nameOf(r),
          sub: `${r.request_number} · needed ${dueText(r.required_date)}`,
          value: `${num(r.quantity)} ${unitOf(r)}`,
          badge: <StatusBadge dark status={r.status} />,
        })}
        detail={r => (
          <>
            <PanelHead
              over={<span className="font-semibold">{r.request_number}</span>}
              badges={<><StatusBadge dark status={r.status} /><TypeBadge dark type={r.request_type} /></>}
              title={nameOf(r)}
            />
            <Tiles
              items={[
                ['Quantity', `${num(r.quantity)} ${unitOf(r)}`],
                ['Priority', r.priority],
                [`Needed ${dueText(r.required_date)}`, shortDate(r.required_date)],
                ['Where', r.location || 'Store'],
              ]}
            />
            {r.status !== 'rejected' && <Journey steps={STEPS} at={STEP_AT[r.status] ?? 0} done={r.status === 'fulfilled'} />}
            {r.reason && <p className="mt-5 text-[15px] text-white/90 line-clamp-2">“{r.reason}”</p>}
            <PanelFoot text={NEXT[r.status]}>
              <PanelButton ghost={r.status === 'pending'} onClick={() => setOpenId(r.id)}>See details</PanelButton>
              {r.status === 'pending' && <PanelButton onClick={() => goTo('ranking', r.id)}>Pick suppliers</PanelButton>}
            </PanelFoot>
          </>
        )}
      />

      <div className="mt-5"><ForecastList forecast={forecast} rows={ideas} onCreate={openForm} /></div>

      <RequestDrawer requestId={openId} onClose={() => setOpenId(null)} />
      <CreateRequestDrawer
        open={creating}
        prefill={prefill}
        onClose={() => setCreating(false)}
        onCreated={created => {
          setCreating(false);
          reload();
          forecast.reload();
          setOpenId(created.request.id);
        }}
      />
    </>
  );
}

function TypeBadge({ type, dark }) {
  return type === 'new_item' ? <StatusBadge dark={dark} tone="violet" label="new item" /> : <StatusBadge dark={dark} tone="slate" label="reorder" />;
}

/** Forecast rows that haven't become a request yet. "Create request" opens the form pre-filled. */
const SOURCES = [['', 'All suggestions'], ['forecast', 'From forecasting'], ['trend', 'From trend analyzer']];

function ForecastList({ forecast, rows: all, onCreate }) {
  const [source, setSource] = useState('');
  const [multi, setMulti] = useState(false);
  const rows = source ? all.filter(f => f.source === source) : all;
  const count = s => (s ? all.filter(f => f.source === s).length : all.length);
  return (
    <Card
      title="Suggestions"
      subtitle="Approved in Demand Forecast or Trend Analyzer, not turned into a request yet."
      actions={<Button variant="primary" onClick={() => setMulti(true)} disabled={all.length === 0}>Create request for multiple products</Button>}
    >
      <MultiRequestDrawer open={multi} rows={all} onClose={() => setMulti(false)} />
      <div className="px-4 pb-1">
        <FilterPills label="Filter by source" value={source} onChange={setSource} options={SOURCES.map(([value, label]) => ({ value, label, count: count(value) }))} />
      </div>
      <LoadState
        loading={forecast.loading}
        error={forecast.error}
        offline={forecast.offline}
        empty={rows.length === 0}
        emptyTitle="No approved suggestions"
        emptyText="Suggestions show up here once someone approves them in Demand Forecast or Trend Analyzer."
      >
        <ul className={`grid md:grid-cols-2 xl:grid-cols-3 gap-3 p-5 pt-2 ${forecast.loading ? 'opacity-50' : ''}`}>
          {rows.map(f => (
            <li key={f.key} className="flex flex-col rounded-3xl bg-ink-50 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={f.product_name} />
                <div className="min-w-0">
                  <p className="font-bold text-ink-900 truncate">{f.product_name || '—'}</p>
                  <p className="text-sm text-ink-500">Suggested: {num(f.quantity)} {f.unit_of_measure || ''}</p>
                </div>
              </div>
              <p className="my-3 text-sm text-ink-600">{f.reason || 'No reason given.'}</p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap gap-1.5"><TypeBadge type={f.request_type} /><StatusBadge status={f.priority} /><StatusBadge tone="slate" label={f.source === 'forecast' ? 'forecasting' : 'trend analyzer'} /></span>
                <Button onClick={() => onCreate(f)}>Create request</Button>
              </div>
            </li>
          ))}
        </ul>
      </LoadState>
    </Card>
  );
}
