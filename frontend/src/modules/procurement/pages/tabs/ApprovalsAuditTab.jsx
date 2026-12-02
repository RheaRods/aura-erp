import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi, useMutation } from '../../hooks/useApi';
import { Card, Button, StatusBadge, LoadState, ErrorNote, Drawer, Table, inputClass } from '../../components/ui';
import { inr, num, date, dateTime, offerOf } from '../../utils/format';

const ENTITY_TYPES = ['', 'procurement_request', 'purchase_order', 'goods_receipt', 'procurement_shortlist', 'po_dispatch_attempt', 'vendor_response', 'vendor', 'vendor_evaluation'];

/** Approvals (top 3, fallback POs, counter-offers) + the procurement audit trail. */
export default function ApprovalsAuditTab() {
  const approvals = useApi(opts => procurementApi.listApprovals(opts), [], { live: true });
  const a = approvals.data;
  const [auditKey, setAuditKey] = useState(0);
  const changed = () => { approvals.reload(); setAuditKey(k => k + 1); };

  return (
    <div className="space-y-5">
      <Card title="Waiting for approval" subtitle="Each decision is recorded in the audit trail below.">
        <LoadState
          loading={approvals.loading}
          error={approvals.error}
          offline={approvals.offline}
          empty={!a || a.total === 0}
          emptyTitle="All clear"
          emptyText="No top-3 lists, purchase orders or counter-offers are waiting for a decision."
        >
          {a && (
            <div className="divide-y divide-slate-100">
              {a.shortlists.map(s => <ShortlistApproval key={s.request.id} item={s} onDone={changed} />)}
              {a.purchase_orders.map(po => <PoApproval key={po.id} po={po} onDone={changed} />)}
              {a.counter_offers.map(r => <CounterApproval key={r.id} response={r} onDone={changed} />)}
            </div>
          )}
        </LoadState>
      </Card>
      <AuditTrail key={auditKey} />
    </div>
  );
}

function DecisionRow({ kind, title, detail, onApprove, onReject, approveLabel = 'Approve' }) {
  const [comment, setComment] = useState('');
  const approve = useMutation(onApprove);
  const reject = useMutation(onReject);
  return (
    <div className="p-4 grid md:grid-cols-5 gap-3 items-start">
      <div className="md:col-span-3">
        <div className="flex items-center gap-2"><StatusBadge tone="violet" label={kind} /><span className="text-sm font-medium text-slate-900">{title}</span></div>
        <div className="text-sm text-slate-600 mt-1">{detail}</div>
        {(approve.error || reject.error) && <div className="mt-2"><ErrorNote>{approve.error || reject.error}</ErrorNote></div>}
      </div>
      <div className="md:col-span-2 space-y-2">
        <input value={comment} onChange={e => setComment(e.target.value)} placeholder="Comment (required to reject)" className={inputClass} aria-label="Comment" />
        <div className="flex gap-2">
          <Button variant="success" busy={approve.busy} className="flex-1" onClick={() => approve.run(comment)}>{approveLabel}</Button>
          <Button variant="danger" busy={reject.busy} className="flex-1" disabled={comment.trim().length < 3} onClick={() => reject.run(comment)}>Reject</Button>
        </div>
      </div>
    </div>
  );
}

function ShortlistApproval({ item, onDone }) {
  const id = item.request.id;
  return (
    <DecisionRow
      kind="Top 3"
      title={`${item.request.request_number} · ${item.product?.product_name || item.request.product_name} · ${num(item.request.quantity)}`}
      detail={<>{item.shortlist.map(s => `#${s.rank} ${s.supplier?.name}`).join(' · ')}. Rank #1 estimate <b>{inr(item.estimate)}</b>.</>}
      onApprove={async c => { const r = await procurementApi.approveShortlist(id, { comment: c || null }); onDone(); return r; }}
      onReject={async c => { const r = await procurementApi.rejectShortlist(id, { comment: c }); onDone(); return r; }}
    />
  );
}

function PoApproval({ po, onDone }) {
  return (
    <DecisionRow
      kind="Fallback PO"
      title={`${po.po_number} · ${po.supplier?.name || ''}`}
      detail={<>Total <b>{inr(po.total_amount)}</b> vs approved {inr(po.request?.total_estimate)} for {po.request?.request_number}. Rejecting moves to the next supplier.</>}
      onApprove={async c => { const r = await procurementApi.approvePurchaseOrder(po.id, { comment: c || null }); onDone(); return r; }}
      onReject={async c => { const r = await procurementApi.rejectPurchaseOrder(po.id, { comment: c }); onDone(); return r; }}
    />
  );
}

function CounterApproval({ response, onDone }) {
  const po = response.purchase_order;
  const line = po?.lines?.[0];
  const { newTotal, kind } = offerOf(response, line);
  return (
    <DecisionRow
      kind={kind}
      title={`${po?.po_number} · ${response.supplier?.name || ''}`}
      approveLabel="Accept"
      detail={
        <>
          {response.counter_price != null && <>Offers {inr(response.counter_price)}/unit (was {inr(line?.unit_price)}). </>}
          {response.counter_qty != null && <>Can supply {num(response.counter_qty)} of {num(line?.quantity)}. </>}
          {response.new_delivery_date && <>Delivery on <b>{date(response.new_delivery_date)}</b> (was {date(po?.expected_delivery)}).</>}
          {' '}New total <b>{inr(newTotal)}</b> vs approved {inr(po?.request?.total_estimate)}.
        </>
      }
      onApprove={async c => { const r = await procurementApi.decideResponse(response.id, { decision: 'accept', comment: c || null }); onDone(); return r; }}
      onReject={async c => { const r = await procurementApi.decideResponse(response.id, { decision: 'reject', comment: c }); onDone(); return r; }}
    />
  );
}

function AuditTrail() {
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const audit = useApi(opts => procurementApi.listAudit({ entity_type: entityType || undefined, page, per_page: 25 }, opts), [entityType, page]);
  const rows = audit.data?.data ?? [];
  const meta = audit.data?.meta;

  const columns = [
    { key: 'when', label: 'When', render: r => <span className="whitespace-nowrap text-slate-600">{dateTime(r.created_at)}</span> },
    { key: 'action', label: 'Action', render: r => <span className="font-medium text-slate-900">{r.action.replace(/_/g, ' ').toLowerCase()}</span> },
    { key: 'entity', label: 'On', render: r => <StatusBadge tone="slate" label={(r.entity_type || '—').replace(/_/g, ' ')} /> },
    { key: 'who', label: 'By', render: r => r.user_name || (r.user_id ? 'User' : 'System') },
  ];

  return (
    <Card
      title="Audit trail"
      subtitle="Every procurement action, newest first. Click a row for the details."
      actions={
        <select value={entityType} onChange={e => { setEntityType(e.target.value); setPage(1); }} className={`${inputClass} w-52`} aria-label="Filter by type">
          {ENTITY_TYPES.map(t => <option key={t} value={t}>{t ? t.replace(/_/g, ' ') : 'All types'}</option>)}
        </select>
      }
    >
      <LoadState loading={audit.loading} error={audit.error} offline={audit.offline} empty={rows.length === 0} emptyTitle="No audit entries" emptyText="Actions appear here as soon as anything happens.">
        <Table columns={columns} rows={rows} rowKey={r => r.id} onRowClick={setOpen} dim={audit.loading} />
        {meta && meta.last_page > 1 && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200 text-xs text-slate-500">
            <span>{meta.total} entries · page {meta.current_page} of {meta.last_page}</span>
            <div className="flex gap-1">
              <Button disabled={page <= 1} onClick={() => setPage(p => p - 1)} aria-label="Previous page"><ChevronLeft className="w-4 h-4" /></Button>
              <Button disabled={page >= meta.last_page} onClick={() => setPage(p => p + 1)} aria-label="Next page"><ChevronRight className="w-4 h-4" /></Button>
            </div>
          </div>
        )}
      </LoadState>
      <Drawer open={Boolean(open)} onClose={() => setOpen(null)} title={open ? open.action.replace(/_/g, ' ').toLowerCase() : ''} subtitle={open && `${dateTime(open.created_at)} · ${open.user_name || 'System'}`}>
        {open && (
          <div className="space-y-4 text-sm">
            <div><span className="text-slate-500">On:</span> {open.entity_type} <code className="text-xs text-slate-500">{open.entity_id}</code></div>
            {open.old_values && <JsonBlock title="Before" value={open.old_values} />}
            {open.new_values && <JsonBlock title="After" value={open.new_values} />}
          </div>
        )}
      </Drawer>
    </Card>
  );
}

function JsonBlock({ title, value }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">{title}</div>
      <pre className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-words">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}
