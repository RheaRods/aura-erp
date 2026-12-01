import React, { useState } from 'react';
import procurementApi from '../../api/procurementApi';
import { useApi } from '../../hooks/useApi';
import { Card, Table, StatusBadge, LoadState, inputClass } from '../../components/ui';
import PurchaseOrderDrawer from '../../components/PurchaseOrderDrawer';
import Countdown from '../../components/Countdown';
import { date, inr } from '../../utils/format';

const STATUSES = ['', 'draft', 'pending_approval', 'approved', 'sent', 'confirmed', 'declined', 'cancelled'];

/** Purchase Orders: drafts, approvals, sending and vendor replies. Delivery lives in its own tab. */
export default function PurchaseOrdersTab() {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const list = useApi(
    opts => procurementApi.listPurchaseOrders(status ? { status } : { stage: 'orders' }, opts),
    [status],
  );
  const rows = list.data?.data ?? [];

  const columns = [
    { key: 'po', label: 'PO', render: r => <span className="font-medium text-slate-900">{r.po_number}</span> },
    { key: 'supplier', label: 'Supplier', render: r => r.supplier?.name || '—' },
    { key: 'req', label: 'Request', render: r => r.request?.request_number || '—' },
    { key: 'total', label: 'Total', align: 'right', render: r => inr(r.total_amount) },
    {
      key: 'reply', label: 'Reply by', render: r => {
        const open = (r.dispatch_attempts || []).find(a => a.outcome === 'pending');
        return r.status === 'sent' && open ? <Countdown deadline={open.deadline_at} compact /> : <span className="text-slate-400">{date(r.expected_delivery)}</span>;
      },
    },
    {
      key: 'status', label: 'Status', render: r => (
        <span className="inline-flex gap-1">
          <StatusBadge status={r.status} />
          {r.pending_decisions_count > 0 && <StatusBadge tone="amber" label="counter-offer" />}
        </span>
      ),
    },
  ];

  return (
    <>
      <Card
        title="Purchase Orders"
        subtitle="Draft, approve, send and record the supplier's reply."
        actions={
          <select value={status} onChange={e => setStatus(e.target.value)} className={`${inputClass} w-48`} aria-label="Filter by status">
            {STATUSES.map(s => <option key={s} value={s}>{s ? s.replace(/_/g, ' ') : 'All open & recent'}</option>)}
          </select>
        }
      >
        <LoadState
          loading={list.loading}
          error={list.error}
          offline={list.offline}
          empty={rows.length === 0}
          emptyTitle="No purchase orders"
          emptyText="A draft PO is created automatically when a top 3 is approved in Vendor Ranking."
        >
          <Table columns={columns} rows={rows} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} dim={list.loading} />
        </LoadState>
      </Card>
      <PurchaseOrderDrawer poId={openId} onClose={() => setOpenId(null)} onChanged={list.reload} onOpenPo={setOpenId} />
    </>
  );
}
