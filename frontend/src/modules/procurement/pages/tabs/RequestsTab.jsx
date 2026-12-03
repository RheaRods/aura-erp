import React, { useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi } from '../../hooks/useApi';
import { useStatusList } from '../../hooks/useStatusList';
import { Card, Button, StatusBadge, LoadState } from '../../components/ui';
import { Bars, Board, FilterTabs, Journey, PageHead, SheetButton, SheetFoot, SheetHead, Split, StatCard, StatRow, Facts } from '../../components/board';
import RequestDrawer from '../../components/RequestDrawer';
import CreateRequestDrawer from '../../components/CreateRequestDrawer';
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
export default function RequestsTab({ goTo }) {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState(null); // forecast row being turned into a request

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
        actions={<Button variant="primary" onClick={() => openForm(null)} className="px-6 py-4"><Plus className="w-4 h-4" /> New request</Button>}
      />

      <StatRow>
        <StatCard onClick={() => setStatus('pending')} label="Waiting for suppliers" value={ready ? pending : '–'} unit={pending === 1 ? 'request' : 'requests'} note={scope || (pending ? 'Pick a top 3 for each' : 'Nothing is waiting')}>
          <Split
            parts={[
              { label: 'Waiting', value: pending, className: 'bg-yellow-300' },
              { label: 'Approved', value: allRows.filter(r => r.status === 'approved').length, className: 'bg-slate-900' },
            ]}
          />
        </StatCard>
        <StatCard label="Needed this week" value={ready ? week.reduce((s, d) => s + d.value, 0) : '–'} unit="open" note={late ? `${late} more past the date` : scope || 'None past the date'}>
          <Bars items={week} />
        </StatCard>
        <StatCard label="Urgent and high" value={ready ? by('urgent', 'high') : '–'} unit={`of ${open.length} open`} note={scope}>
          <Split
            parts={[
              { label: 'Urgent', value: by('urgent'), className: 'bg-slate-900' },
              { label: 'High', value: by('high'), className: 'bg-yellow-300' },
              { label: 'Other', value: open.length - by('urgent', 'high'), className: 'bg-white' },
            ]}
          />
        </StatCard>
        <StatCard label="Ideas from forecasting" value={forecast.data ? ideas.length : '–'} unit={ideas.length === 1 ? 'idea' : 'ideas'} note={ideas.length ? 'Turn one into a request' : 'Nothing new right now'}>
          {ideas.slice(0, 2).map(f => (
            <button
              key={f.key}
              type="button"
              onClick={() => openForm(f)}
              className="w-full flex items-center gap-2 border-t border-slate-900 py-2 text-left text-sm hover:bg-yellow-300"
            >
              <span className="flex-1 min-w-0 truncate font-semibold">{f.product_name || 'Idea'}</span>
              <span className="tabular-nums whitespace-nowrap">{num(f.quantity)} {f.unit_of_measure || ''}</span>
              <ArrowRight className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            </button>
          ))}
        </StatCard>
      </StatRow>

      <Board
        title="All requests"
        filters={<FilterTabs label="Filter by status" value={status} onChange={setStatus} options={STATUSES.map(s => ({ value: s, label: s || 'All', count: count(s) }))} />}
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
          badge: <StatusBadge status={r.status} />,
        })}
        detail={r => (
          <>
            <SheetHead
              over={r.request_number}
              badges={<><StatusBadge status={r.status} /><TypeBadge type={r.request_type} /></>}
              title={nameOf(r)}
            />
            <Facts
              items={[
                ['Quantity', `${num(r.quantity)} ${unitOf(r)}`],
                ['Priority', r.priority],
                [`Needed ${dueText(r.required_date)}`, shortDate(r.required_date)],
                ['Where', r.location || 'Store'],
              ]}
            />
            {r.status !== 'rejected' && <div className="p-6"><Journey steps={STEPS} at={STEP_AT[r.status] ?? 0} done={r.status === 'fulfilled'} /></div>}
            {r.reason && <p className="px-6 pb-6 line-clamp-2 text-slate-600">Why: {r.reason}</p>}
            <SheetFoot text={NEXT[r.status]}>
              <SheetButton quiet={r.status === 'pending'} onClick={() => setOpenId(r.id)}>See details</SheetButton>
              {r.status === 'pending' && <SheetButton onClick={() => goTo('ranking', r.id)}>Pick suppliers</SheetButton>}
            </SheetFoot>
          </>
        )}
      />

      <div className="mt-6"><ForecastList forecast={forecast} rows={ideas} onCreate={openForm} /></div>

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

function TypeBadge({ type }) {
  return type === 'new_item' ? <StatusBadge tone="violet" label="new item" /> : <StatusBadge tone="slate" label="reorder" />;
}

/** Forecast rows that haven't become a request yet. "Create request" opens the form pre-filled. */
function ForecastList({ forecast, rows, onCreate }) {
  const [all, setAll] = useState(false);
  return (
    <Card title="From forecasting" subtitle="Suggestions from the forecasting module that aren't requests yet.">
      <LoadState
        loading={forecast.loading}
        error={forecast.error}
        offline={forecast.offline}
        empty={rows.length === 0}
        emptyTitle="No new suggestions"
        emptyText="Reorder recommendations and new-item ideas show up here once the forecasting module produces them."
      >
        <ul className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 -mr-px -mb-px ${forecast.loading ? 'opacity-50' : ''}`}>
          {(all ? rows : rows.slice(0, 6)).map(f => (
            <li key={f.key} className="flex flex-col p-4 border-r border-b border-slate-900">
              <div className="flex items-start justify-between gap-3">
                <p className="text-lg leading-tight font-bold">{f.product_name || '—'}</p>
                <p className="disp text-2xl whitespace-nowrap">{num(f.quantity)} {f.unit_of_measure || ''}</p>
              </div>
              <p className="my-3 text-sm text-slate-600">{f.reason || 'No reason given.'}</p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <span className="flex gap-1.5"><TypeBadge type={f.request_type} /><StatusBadge status={f.priority} /></span>
                <Button onClick={() => onCreate(f)}>Create request</Button>
              </div>
            </li>
          ))}
        </ul>
        {rows.length > 6 && !all && (
          <Button onClick={() => setAll(true)} className="w-full py-4 !border-0 !border-t !border-slate-900 -outline-offset-4">Show all {rows.length}<ArrowRight className="w-4 h-4" /></Button>
        )}
      </LoadState>
    </Card>
  );
}
