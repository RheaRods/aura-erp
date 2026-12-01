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

  const list = useApi(opts => procurementApi.listRequests({ status: status || undefined, per_page: 50 }, opts), [status]);
  const rows = list.data?.data ?? [];

  const columns = [
    { key: 'no', label: 'Request', render: r => <span className="font-medium text-slate-900">{r.request_number}</span> },
    { key: 'product', label: 'Product', render: r => r.product?.product_name || r.product_name || r.title },
    { key: 'qty', label: 'Qty', align: 'right', render: r => `${num(r.quantity)} ${r.product?.unit_of_measure || ''}` },
    { key: 'priority', label: 'Priority', render: r => <StatusBadge status={r.priority} /> },
    { key: 'needed', label: 'Needed by', render: r => date(r.required_date) },
    { key: 'status', label: 'Status', render: r => <StatusBadge status={r.status} /> },
  ];

  return (
    <>
      <Card
        title="Requests"
        subtitle="Reorder requests waiting for suppliers, approval or delivery."
        actions={
          <>
            <select value={status} onChange={e => setStatus(e.target.value)} className={`${inputClass} w-40`} aria-label="Filter by status">
              {STATUSES.map(s => <option key={s} value={s}>{s ? s[0].toUpperCase() + s.slice(1) : 'All statuses'}</option>)}
            </select>
            <Button variant="primary" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> New request</Button>
          </>
        }
      >
        <LoadState
          loading={list.loading}
          error={list.error}
          offline={list.offline}
          empty={rows.length === 0}
          emptyTitle={status ? `No ${status} requests` : 'No requests yet'}
          emptyText="Create a request when stock of a product needs topping up."
        >
          <Table columns={columns} rows={rows} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} dim={list.loading} />
        </LoadState>
      </Card>

      <RequestDrawer requestId={openId} onClose={() => setOpenId(null)} />
      <CreateRequestDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={created => {
          setCreating(false);
          list.reload();
          setOpenId(created.request.id);
        }}
      />
    </>
  );
}
