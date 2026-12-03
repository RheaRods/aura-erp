import React, { useState } from 'react';
import procurementApi from '../../api/procurementApi';
import { useStatusList } from '../../hooks/useStatusList';
import { StatusBadge } from '../../components/ui';
import { Area, Board, FilterTabs, Journey, PageHead, SheetButton, SheetFoot, SheetHead, Split, StatCard, StatRow, Facts } from '../../components/board';
import PurchaseOrderDrawer from '../../components/PurchaseOrderDrawer';
import Countdown from '../../components/Countdown';
import { inr, inrWhole, num, shortDate } from '../../utils/format';

const STATUSES = ['', 'draft', 'pending_approval', 'approved', 'sent', 'confirmed', 'declined', 'cancelled'];
const DEAD = ['declined', 'cancelled'];
const STEPS = ['Draft', 'Approved', 'Sent', 'Confirmed'];
const STEP_AT = { draft: 0, pending_approval: 0, approved: 1, sent: 2, confirmed: 3 };
const NEXT = {
  draft: ['Check the prices, then send it to the supplier.', 'Review and send'],
  pending_approval: ['A manager has to approve this order first.', 'Open order'],
  approved: ['Approved and ready to go to the supplier.', 'Send order'],
  sent: ['Waiting for the supplier to say yes or no.', 'Record reply'],
  confirmed: ['The supplier said yes. Follow the delivery next.', 'Open order'],
  declined: ["This supplier couldn't take the order.", 'Open order'],
  cancelled: ['This order was cancelled.', 'Open order'],
};

const waitingFor = r => (r.status === 'sent' ? (r.dispatch_attempts || []).find(a => a.outcome === 'pending') : null);
const qtyOf = r => (r.lines || []).reduce((s, l) => s + Number(l.quantity || 0), 0);

/** Purchase Orders: drafts, approvals, sending and vendor replies. Delivery lives in its own tab. */
export default function PurchaseOrdersTab({ goTo, focusId }) {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(focusId);
  const { list, rows, allRows, scope, count, reload } = useStatusList(
    (s, opts) => procurementApi.listPurchaseOrders(s ? { status: s } : { stage: 'orders' }, opts),
    status,
  );

  const live = allRows.filter(r => !DEAD.includes(r.status));
  const total = live.reduce((s, r) => s + Number(r.total_amount || 0), 0);
  const is = (...s) => allRows.filter(r => s.includes(r.status)).length;
  const deadlines = allRows.map(r => waitingFor(r)?.deadline_at).filter(Boolean).sort();
  const spend = {};
  live.forEach(r => { if (r.supplier?.name) spend[r.supplier.name] = (spend[r.supplier.name] || 0) + Number(r.total_amount || 0); });
  const top = Object.entries(spend).sort((a, b) => b[1] - a[1]);
  const ready = Boolean(list.data);

  return (
    <>
      <PageHead title="Purchase Orders" subtitle="Send orders out and get a yes from the supplier." />

      <StatRow>
        <StatCard label="Value of live orders" value={ready ? inrWhole(total) : '–'} note={scope || `${live.length} ${live.length === 1 ? 'order' : 'orders'}, not counting declined`}>
          <Area values={[...live].reverse().map(r => Number(r.total_amount || 0))} label="Order totals, oldest to newest" />
        </StatCard>
        <StatCard onClick={() => setStatus('draft')} label="Ready to send" value={ready ? is('draft', 'approved') : '–'} unit={is('draft', 'approved') === 1 ? 'order' : 'orders'} note={is('pending_approval') ? `${is('pending_approval')} more need approval` : scope || 'None stuck in approval'}>
          <Split
            parts={[
              { label: 'To send', value: is('draft', 'approved'), className: 'bg-yellow-300' },
              { label: 'Sent', value: is('sent'), className: 'bg-blue-600' },
              { label: 'Confirmed', value: is('confirmed'), className: 'bg-slate-900' },
            ]}
          />
        </StatCard>
        <StatCard onClick={() => setStatus('sent')} label="Waiting for a reply" value={ready ? is('sent') : '–'} unit={is('sent') === 1 ? 'supplier' : 'suppliers'} note={deadlines.length ? null : 'Nobody owes us an answer'}>
          {deadlines.length === 0 ? (
            <Split parts={[{ label: 'Said yes', value: is('confirmed'), className: 'bg-slate-900' }, { label: 'Said no', value: is('declined'), className: 'bg-white' }]} />
          ) : (
            <span className="flex items-baseline justify-between gap-2 bg-yellow-300 text-slate-900 border border-slate-900 px-3 py-2"><span className="text-sm">First deadline</span><Countdown deadline={deadlines[0]} compact /></span>
          )}
        </StatCard>
        <StatCard label="Top supplier by value" value={top[0] ? inrWhole(top[0][1]) : '–'} note={top[0]?.[0] || 'No orders yet'}>
          {top.slice(0, 3).map(([name, value]) => (
            <span key={name} className="block mt-2 text-[13px]" title={inr(value)}>
              <span className="flex justify-between gap-2"><span className="truncate">{name}</span><b className="tabular-nums">{Math.round((value / total) * 100) || 0}%</b></span>
              <span className="block h-1.5 mt-1 bg-slate-200"><span className="block h-full bg-slate-900" style={{ width: `${(value / total) * 100 || 0}%` }} /></span>
            </span>
          ))}
        </StatCard>
      </StatRow>

      <Board
        title="Orders"
        filters={<FilterTabs label="Filter by status" value={status} onChange={setStatus} options={STATUSES.map(s => ({ value: s, label: s.replace(/_/g, ' ') || 'All', count: count(s) }))} />}
        list={list}
        rows={rows}
        rowKey={r => r.id}
        onOpen={r => setOpenId(r.id)}
        emptyTitle="No purchase orders"
        emptyText="A draft PO is created automatically when a top 3 is approved in Vendor Ranking."
        row={r => {
          const open = waitingFor(r);
          return {
            name: r.supplier?.name || 'No supplier',
            sub: <>{r.po_number}{open ? <> · <Countdown deadline={open.deadline_at} compact inherit /></> : ` · ${r.request?.product_name || ''}`}</>,
            value: inr(r.total_amount),
            badge: r.pending_decisions_count > 0 ? <StatusBadge tone="amber" label="counter-offer" /> : <StatusBadge status={r.status} />,
          };
        }}
        detail={r => {
          const open = waitingFor(r);
          const [text, action] = NEXT[r.status] || ['', 'Open order'];
          return (
            <>
              <SheetHead
                over={r.po_number}
                badges={<><StatusBadge status={r.status} />{r.pending_decisions_count > 0 && <StatusBadge tone="amber" label="counter-offer" />}</>}
                title={r.request?.product_name || r.po_number}
                name={r.supplier?.name || 'No supplier'}
                side={r.supplier?.city}
              />
              <Facts
                items={[
                  ['Total', inr(r.total_amount)],
                  ['Quantity', num(qtyOf(r))],
                  ['Expected', shortDate(r.expected_delivery)],
                  ['Request', r.request?.request_number || '—'],
                ]}
              />
              {!DEAD.includes(r.status) && <div className="p-6"><Journey steps={STEPS} at={STEP_AT[r.status] ?? 0} done={r.status === 'confirmed'} /></div>}
              {open && (
                <p className="flex items-center justify-between gap-3 mx-6 mb-6 -mt-2 text-lg"><span>Time left to reply</span><Countdown deadline={open.deadline_at} compact /></p>
              )}
              <SheetFoot text={r.pending_decisions_count > 0 ? 'The supplier made a counter-offer. Someone has to decide.' : text}>
                <SheetButton quiet={r.status === 'confirmed'} onClick={() => setOpenId(r.id)}>{r.pending_decisions_count > 0 ? 'See the offer' : action}</SheetButton>
                {r.status === 'confirmed' && <SheetButton onClick={() => goTo('deliveries', r.id)}>Follow delivery</SheetButton>}
              </SheetFoot>
            </>
          );
        }}
      />
      <PurchaseOrderDrawer poId={openId} onClose={() => setOpenId(null)} onChanged={reload} onOpenPo={setOpenId} />
    </>
  );
}
