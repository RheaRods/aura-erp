import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi } from '../../hooks/useApi';
import { Card, Button, Table, StatusBadge, LoadState, inputClass } from '../../components/ui';
import RequestDrawer from '../../components/RequestDrawer';
import CreateRequestDrawer from '../../components/CreateRequestDrawer';
import { date, num } from '../../utils/format';

const STATUSES = ['', 'pending', 'approved', 'fulfilled', 'rejected', 'draft'];

/** Requests: list with status filter → row opens a detail drawer; "New request" opens the form. */
export default function RequestsTab() {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState(null); // forecast row being turned into a request

  const list = useApi(opts => procurementApi.listRequests({ status: status || undefined, per_page: 50 }, opts), [status], { live: true });
  const rows = list.data?.data ?? [];
  const forecast = useApi(opts => procurementApi.listForecastItems(opts), []);
  const openForm = row => {
    setPrefill(row);
    setCreating(true);
  };

  const columns = [
    { key: 'no', label: 'Request', render: r => <span className="font-medium text-slate-900">{r.request_number}</span> },
    { key: 'product', label: 'Product', render: r => r.product?.product_name || r.product_name || r.title },
    { key: 'type', label: 'Type', render: r => <TypeBadge type={r.request_type} /> },
    { key: 'qty', label: 'Qty', align: 'right', render: r => `${num(r.quantity)} ${r.product?.unit_of_measure || r.unit_of_measure || ''}` },
    { key: 'priority', label: 'Priority', render: r => <StatusBadge status={r.priority} /> },
    { key: 'needed', label: 'Needed by', render: r => date(r.required_date) },
    { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
  ];

  return (
    <>
      <div className="space-y-5">
        <Card
          title="Requests"
          subtitle="Reorders and new items waiting for suppliers, approval or delivery."
          actions={
            <>
              <select value={status} onChange={e => setStatus(e.target.value)} className={`${inputClass} w-40`} aria-label="Filter by status">
                {STATUSES.map(s => <option key={s} value={s}>{s ? s[0].toUpperCase() + s.slice(1) : 'All statuses'}</option>)}
              </select>
              <Button variant="primary" onClick={() => openForm(null)}><Plus className="w-4 h-4" /> New request</Button>
            </>
          }
        >
          <LoadState
            loading={list.loading}
            error={list.error}
            offline={list.offline}
            empty={rows.length === 0}
            emptyTitle={status ? `No ${status} requests` : 'No requests yet'}
            emptyText="Create a request to top up a product, or to bring in a new one."
          >
            <Table columns={columns} rows={rows} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} dim={list.loading} />
          </LoadState>
        </Card>

        <ForecastList forecast={forecast} onCreate={openForm} />
      </div>

      <RequestDrawer requestId={openId} onClose={() => setOpenId(null)} />
      <CreateRequestDrawer
        open={creating}
        prefill={prefill}
        onClose={() => setCreating(false)}
        onCreated={created => {
          setCreating(false);
          list.reload();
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
function ForecastList({ forecast, onCreate }) {
  const rows = forecast.data?.data ?? [];
  const columns = [
    { key: 'product', label: 'Product', render: f => <span className="font-medium text-slate-900">{f.product_name || '—'}</span> },
    { key: 'type', label: 'Type', render: f => <TypeBadge type={f.request_type} /> },
    { key: 'qty', label: 'Suggested qty', align: 'right', render: f => `${num(f.quantity)} ${f.unit_of_measure || ''}` },
    { key: 'priority', label: 'Priority', render: f => <StatusBadge status={f.priority} /> },
    { key: 'reason', label: 'Why', render: f => <span className="text-slate-600">{f.reason || '—'}</span> },
    { key: 'action', label: '', align: 'right', render: f => <Button onClick={() => onCreate(f)}>Create request</Button> },
  ];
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
        <Table columns={columns} rows={rows} rowKey={f => f.key} dim={forecast.loading} />
      </LoadState>
    </Card>
  );
}
