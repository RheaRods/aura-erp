import React, { useState } from 'react';
import procurementApi from '../../api/procurementApi';
import { useApi } from '../../hooks/useApi';
import { Card, Table, StatusBadge, LoadState, inputClass } from '../../components/ui';
import DeliveryDrawer from '../../components/DeliveryDrawer';
import { InvoiceBadge } from '../../components/InvoiceSection';
import { date, inr, receiptProgress } from '../../utils/format';

const STATUSES = ['', 'confirmed', 'dispatched', 'out_for_delivery', 'delivered'];

/** Deliveries & Receipts: confirmed POs on their way in → track delivery, receive goods, review. */
export default function DeliveriesReceiptsTab() {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const list = useApi(opts => procurementApi.listPurchaseOrders(status ? { status } : { stage: 'deliveries' }, opts), [status], { live: true });
  const rows = list.data?.data ?? [];

  const columns = [
    { key: 'po', label: 'PO', render: r => <span className="font-medium text-slate-900">{r.po_number}</span> },
    { key: 'supplier', label: 'Supplier', render: r => r.supplier?.name || '—' },
    { key: 'req', label: 'Product', render: r => r.request?.product_name || '—' },
    { key: 'exp', label: 'Expected', render: r => date(r.expected_delivery) },
    { key: 'total', label: 'Total', align: 'right', render: r => inr(r.total_amount) },
    {
      key: 'status', label: 'Status', render: r => (
        <span className="inline-flex gap-1">
          <StatusBadge status={r.status} />
          {receiptProgress(r) === 'partial' && <StatusBadge tone="amber" label="partially received" />}
          <InvoiceBadge status={r.invoice_status} />
        </span>
      ),
    },
  ];

  return (
    <>
      <Card
        title="Deliveries & Receipts"
        subtitle="Track confirmed orders and record what arrived."
        actions={
          <select value={status} onChange={e => setStatus(e.target.value)} className={`${inputClass} w-48`} aria-label="Filter by status">
            {STATUSES.map(s => <option key={s} value={s}>{s ? s.replace(/_/g, ' ') : 'All deliveries'}</option>)}
          </select>
        }
      >
        <LoadState
          loading={list.loading}
          error={list.error}
          offline={list.offline}
          empty={rows.length === 0}
          emptyTitle="Nothing on its way"
          emptyText="POs appear here once the supplier confirms them."
        >
          <Table columns={columns} rows={rows} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} dim={list.loading} />
        </LoadState>
      </Card>
      <DeliveryDrawer poId={openId} onClose={() => setOpenId(null)} onChanged={list.reload} />
    </>
  );
}
