import React, { useState } from 'react';
import { IndianRupee, Hourglass, Send, Building2 } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useStatusList } from '../../hooks/useStatusList';
import { StatusBadge } from '../../components/ui';
import { Area, Avatar, Board, FilterPills, Journey, PageHead, PanelButton, PanelFoot, PanelHead, Split, StatCard, StatRow, Tiles } from '../../components/board';
import PurchaseOrderDrawer from '../../components/PurchaseOrderDrawer';
import Countdown from '../../components/Countdown';
import { inr, inrWhole, itemsOf, num, shortDate } from '../../utils/format';

const STATUSES = ['', 'draft', 'pending_approval', 'approved', 'sent', 'confirmed', 'declined', 'cancelled'];
const DEAD = ['declined', 'cancelled'];
const STEPS = ['Draft', 'Approved', 'Sent', 'Confirmed'];
const STEP_AT = { draft: 0, pending_approval: 0, approved: 1, sent: 2, confirmed: 3 };
const NEXT = {
  draft: ['Check the prices, then send it to the supplier.', 'Review and send'],
  pending_approval: ['A manager has to approve this order first.', 'Open order'],
  approved: ['Approved and ready to go to the supplier.', 'Send order'],
  sent: ['Waiting for the supplier to say yes or no.', 'Record reply'],
  confirmed: ['This order is confirmed. Follow the delivery next.', 'Open order'],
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
        <StatCard label="Value of live orders" icon={IndianRupee} tone="green" value={ready ? inrWhole(total) : '–'} note={scope || `${live.length} ${live.length === 1 ? 'order' : 'orders'}, not counting declined`}>
          <Area values={[...live].reverse().map(r => Number(r.total_amount || 0))} label="Order totals, oldest to newest" />
        </StatCard>
        <StatCard label="Ready to send" icon={Send} value={ready ? is('draft', 'approved') : '–'} unit={is('draft', 'approved') === 1 ? 'order' : 'orders'} note={is('pending_approval') ? `${is('pending_approval')} more need approval` : scope || 'None stuck in approval'}>
          <Split
            parts={[
              { label: 'To send', value: is('draft', 'approved'), className: 'bg-iris-600' },
              { label: 'Sent', value: is('sent'), className: 'bg-amber-400' },
              { label: 'Confirmed', value: is('confirmed'), className: 'bg-emerald-500' },
            ]}
          />
        </StatCard>
        <StatCard label="Waiting for a reply" icon={Hourglass} tone="amber" value={ready ? is('sent') : '–'} unit={is('sent') === 1 ? 'supplier' : 'suppliers'} note={deadlines.length ? null : 'Nobody owes us an answer'}>
          {deadlines.length > 0 && (
            <div className="mx-5 mb-4 rounded-2xl bg-amber-100 px-4 py-2.5 text-amber-900"><span className="block text-xs">First deadline</span><Countdown deadline={deadlines[0]} compact /></div>
          )}
        </StatCard>
        <StatCard label="Top supplier by value" icon={Building2} value={top[0]?.[0] || '–'} note={top[0] ? inr(top[0][1]) : 'No orders yet'}>
          <div className="flex items-end gap-2 px-5">
            {top.slice(0, 3).map(([name, value], i) => (
              <div key={name} title={`${name}: ${inr(value)}`} className={`flex-1 min-w-0 rounded-t-2xl px-3 pt-2.5 text-xs ${i === 0 ? 'bg-gradient-to-b from-iris-600 to-iris-500 text-white h-16' : 'bg-ink-100 text-ink-700 h-12'}`}>
                <span className="block font-semibold truncate">{name}</span>
                <span className="block tabular-nums">{Math.round((value / total) * 100) || 0}%</span>
              </div>
            ))}
          </div>
        </StatCard>
      </StatRow>

      <Board
        title="Orders"
        filters={<FilterPills label="Filter by status" value={status} onChange={setStatus} options={STATUSES.map(s => ({ value: s, label: s.replace(/_/g, ' ') || 'All', count: count(s) }))} />}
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
            sub: <>{r.po_number}{open ? <> · <Countdown deadline={open.deadline_at} compact inherit /></> : ` · ${itemsOf(r)}`}</>,
            value: inr(r.total_amount),
            badge: r.pending_decisions_count > 0 ? <StatusBadge dark tone="amber" label="counter-offer" />
              : r.pending_checks_count > 0 ? <StatusBadge dark tone="amber" label="check reply" /> : <StatusBadge dark status={r.status} />,
          };
        }}
        detail={r => {
          const open = waitingFor(r);
          const [text, action] = NEXT[r.status] || ['', 'Open order'];
          return (
            <>
              <PanelHead
                over={<span className="font-semibold">{r.po_number}</span>}
                badges={<><StatusBadge dark status={r.status} />{r.pending_decisions_count > 0 && <StatusBadge dark tone="amber" label="counter-offer" />}{r.pending_checks_count > 0 && <StatusBadge dark tone="amber" label="check reply" />}</>}
                title={inr(r.total_amount)}
                name={r.supplier?.name || 'No supplier'}
                side={r.supplier?.city}
              />
              <Tiles
                items={[
                  [(r.lines || []).length > 1 ? 'Items' : 'Product', itemsOf(r) || '—'],
                  ['Quantity', num(qtyOf(r))],
                  ['Expected', shortDate(r.expected_delivery)],
                  ['Request', r.request?.request_number || '—'],
                ]}
              />
              {!DEAD.includes(r.status) && <Journey steps={STEPS} at={STEP_AT[r.status] ?? 0} done={r.status === 'confirmed'} />}
              {open && (
                <p className="mt-5 inline-flex items-center gap-2 self-start rounded-full bg-white/15 px-4 py-2 font-semibold">
                  <Hourglass className="w-4 h-4" /> Reply: <Countdown deadline={open.deadline_at} compact inherit />
                </p>
              )}
              <PanelFoot text={r.pending_decisions_count > 0 ? 'The supplier made a counter-offer. Someone has to decide.' : r.pending_checks_count > 0 ? 'A reply was typed in. It counts once the supplier or a manager has checked it.' : text}>
                <PanelButton ghost={r.status === 'confirmed'} onClick={() => setOpenId(r.id)}>{r.pending_decisions_count > 0 ? 'See the offer' : r.pending_checks_count > 0 ? 'Check the reply' : action}</PanelButton>
                {r.status === 'confirmed' && <PanelButton onClick={() => goTo('deliveries', r.id)}>Follow delivery</PanelButton>}
              </PanelFoot>
            </>
          );
        }}
      />
      <PurchaseOrderDrawer poId={openId} onClose={() => setOpenId(null)} onChanged={reload} onOpenPo={setOpenId} />
    </>
  );
}
