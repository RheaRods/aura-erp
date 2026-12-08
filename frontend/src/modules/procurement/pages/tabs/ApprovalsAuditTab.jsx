import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi, useMutation } from '../../hooks/useApi';
import { Card, Button, StatusBadge, LoadState, ErrorNote, Drawer, Table, inputClass } from '../../components/ui';
import { PageHead } from '../../components/board';
import { inr, itemsOf, num, date, dateTime, offerOf } from '../../utils/format';

const ENTITY_TYPES = ['', 'procurement_request', 'purchase_order', 'goods_receipt', 'procurement_shortlist', 'po_dispatch_attempt', 'vendor_response', 'vendor', 'vendor_evaluation'];

/** Approvals (top 3, fallback POs, counter-offers) + the procurement audit trail. */
export default function ApprovalsAuditTab() {
  const approvals = useApi(opts => procurementApi.listApprovals(opts), [], { live: true });
  const a = approvals.data;
  const [auditKey, setAuditKey] = useState(0);
  const changed = () => { approvals.reload(); setAuditKey(k => k + 1); };

  return (
    <>
      <PageHead title="Approvals & Audit" subtitle="Decide what's waiting, and look up who did what." />
      <section className="rise rounded-[30px] bg-ink-900 text-white p-4 md:p-5 mb-5">
        <div className="flex items-center gap-3 px-1 pb-4">
          <h2 className="text-lg font-bold">Waiting for your decision</h2>
          {a?.total > 0 && <span className="min-w-[1.75rem] px-2 rounded-full bg-gradient-to-r from-iris-600 to-iris-500 text-center text-sm leading-7 font-bold tabular-nums">{a.total}</span>}
        </div>
        <LoadState
          dark
          loading={approvals.loading}
          error={approvals.error}
          offline={approvals.offline}
          empty={!a || a.total === 0}
          emptyTitle="All clear"
          emptyText="No top-3 lists, purchase orders, counter-offers or typed-in replies are waiting for a decision."
        >
          {a && (
            <div className={`grid grid-cols-1 gap-3 ${a.total > 1 ? 'xl:grid-cols-2' : ''}`}>
              {a.shortlists.map(s => <ShortlistApproval key={s.request.id} item={s} onDone={changed} />)}
              {a.purchase_orders.map(po => <PoApproval key={po.id} po={po} onDone={changed} />)}
              {a.counter_offers.map(r => <CounterApproval key={r.id} response={r} onDone={changed} />)}
              {(a.reply_checks ?? []).map(r => <ReplyCheckApproval key={r.id} response={r} onDone={changed} />)}
            </div>
          )}
        </LoadState>
      </section>
      <AuditTrail key={auditKey} />
    </>
  );
}

function DecisionRow({ kind, title, detail, onApprove, onReject, approveLabel = 'Approve', rejectLabel = 'Reject', hint = 'Comment (required to reject)', needsComment = false }) {
  const [comment, setComment] = useState('');
  const approve = useMutation(onApprove);
  const reject = useMutation(onReject);
  return (
    <div className="flex flex-col rounded-[24px] bg-white text-ink-900 p-5">
      <div><StatusBadge tone="violet" label={kind} /></div>
      <h3 className="mt-2 text-lg font-bold leading-snug">{title}</h3>
      <div className="mt-1 mb-4 text-sm text-ink-600">{detail}</div>
      {(approve.error || reject.error) && <div className="mb-3"><ErrorNote>{approve.error || reject.error}</ErrorNote></div>}
      <div className="mt-auto space-y-2.5">
        <input value={comment} onChange={e => setComment(e.target.value)} placeholder={hint} className={inputClass} aria-label="Comment" />
        <div className="flex gap-2">
          <Button variant="primary" busy={approve.busy} className="flex-1" disabled={needsComment && comment.trim().length < 3} onClick={() => approve.run(comment)}>{approveLabel}</Button>
          <Button variant="danger" busy={reject.busy} className="flex-1" disabled={comment.trim().length < 3} onClick={() => reject.run(comment)}>{rejectLabel}</Button>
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
      detail={<>Total <b>{inr(po.total_amount)}</b> vs approved {inr(po.approved_amount ?? po.request?.total_estimate)} for {(po.lines || []).length > 1 ? `${po.lines.length} items (${itemsOf(po)})` : po.request?.request_number}. Rejecting moves to the next supplier.</>}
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

/** A yes or no that staff typed in. It only counts once someone has checked it. */
function ReplyCheckApproval({ response, onDone }) {
  const decide = decision => async c => { const r = await procurementApi.decideResponse(response.id, { decision, comment: c }); onDone(); return r; };
  return (
    <DecisionRow
      kind="Check reply"
      title={`${response.purchase_order?.po_number} · ${response.supplier?.name || ''}`}
      detail={<>Staff typed in that the supplier said <b>{response.intent === 'confirm' ? 'yes' : 'no'}</b>: “{response.raw_text}”. The supplier hasn't pressed the button. Is it true?</>}
      hint="How did you check it? e.g. called them"
      needsComment
      approveLabel="It's true"
      rejectLabel="Not true"
      onApprove={decide('accept')}
      onReject={decide('reject')}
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
    { key: 'when', label: 'When', render: r => <span className="whitespace-nowrap text-ink-600">{dateTime(r.created_at)}</span> },
    { key: 'action', label: 'Action', render: r => <span className="font-medium text-ink-900">{r.action.replace(/_/g, ' ').toLowerCase()}</span> },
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
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-ink-200 text-xs text-ink-500">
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
            <div><span className="text-ink-500">On:</span> {open.entity_type} <code className="text-xs text-ink-500">{open.entity_id}</code></div>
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
      <div className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-1">{title}</div>
      <pre className="text-xs bg-ink-50 border border-ink-200 rounded-2xl p-3 overflow-x-auto whitespace-pre-wrap break-words">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}
