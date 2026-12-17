import React, { useState } from 'react';
import { Truck, CalendarClock, PackageCheck, IndianRupee } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useStatusList } from '../../hooks/useStatusList';
import { StatusBadge } from '../../components/ui';
import { Area, Bars, Board, FilterPills, Journey, PageHead, PanelButton, PanelFoot, PanelHead, Ring, Split, StatCard, StatRow, Tiles } from '../../components/board';
import DeliveryDrawer from '../../components/DeliveryDrawer';
import { InvoiceBadge } from '../../components/InvoiceSection';
import { daysUntil, dueText, inr, inrWhole, num, receiptProgress, shortDate } from '../../utils/format';

const STATUSES = ['', 'confirmed', 'dispatched', 'out_for_delivery', 'delivered', 'closed'];
const DONE = ['delivered', 'closed'];
const STEPS = ['Confirmed', 'Dispatched', 'Out for delivery', 'Delivered'];
const NEXT = {
  confirmed: 'The supplier is preparing the goods.',
  dispatched: 'The goods have left the supplier.',
  out_for_delivery: 'Almost here. Get ready to receive it.',
  delivered: 'It has arrived. Record what came in.',
};
const sum = (po, key) => (po.lines || []).reduce((s, l) => s + Number(l[key] || 0), 0);

/** Deliveries & Receipts: confirmed POs on their way in → track delivery, receive goods, review. */
export default function DeliveriesReceiptsTab({ goTo, focusId }) {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(focusId);
  const { list, rows, allRows, scope, count, reload } = useStatusList(
    (s, opts) => procurementApi.listPurchaseOrders(s ? { status: s } : { stage: 'deliveries' }, opts),
    status,
  );

  const coming = allRows.filter(r => !DONE.includes(r.status));
  const next = coming.filter(r => r.expected_delivery).sort((a, b) => new Date(a.expected_delivery) - new Date(b.expected_delivery))[0];
  const late = coming.filter(r => r.expected_delivery && daysUntil(r.expected_delivery) < 0).length;
  const full = allRows.filter(r => receiptProgress(r) === 'full').length;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() + i);
    const value = coming.filter(r => r.expected_delivery && daysUntil(r.expected_delivery) === i).length;
    return { label: day.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2), value, title: `${shortDate(day)}: ${value} expected` };
  });
  const ready = Boolean(list.data);

  return (
    <>
      <PageHead title="Deliveries & Receipts" subtitle="See what's on the way, and record what arrived." />

      <StatRow>
        <StatCard label="On the way" icon={Truck} value={ready ? coming.length : '–'} unit={coming.length === 1 ? 'delivery' : 'deliveries'} note={late ? `${late} later than planned` : scope || 'None running late'}>
          <Split
            parts={[
              { label: 'Preparing', value: coming.filter(r => r.status === 'confirmed').length, className: 'bg-iris-300' },
              { label: 'Moving', value: coming.filter(r => r.status !== 'confirmed').length, className: 'bg-iris-600' },
            ]}
          />
        </StatCard>
        <StatCard label="Next to arrive" icon={CalendarClock} tone="amber" value={next ? shortDate(next.expected_delivery) : '–'} note={next ? `${next.request?.product_name || next.po_number}, ${dueText(next.expected_delivery)}` : 'Nothing planned'}>
          <Bars items={week} />
        </StatCard>
        <StatCard label="Fully received" icon={PackageCheck} tone="green" value={ready ? full : '–'} unit={`of ${allRows.length}`} note={scope}>
          <div className="flex justify-end px-5 pb-4">
            <Ring value={allRows.length ? full / allRows.length : 0} size={72} stroke={9} color="#2f9272"><b className="text-sm tabular-nums">{allRows.length ? Math.round((full / allRows.length) * 100) : 0}%</b></Ring>
          </div>
        </StatCard>
        <StatCard label="Value on the way" icon={IndianRupee} value={ready ? inrWhole(coming.reduce((s, r) => s + Number(r.total_amount || 0), 0)) : '–'} note={scope}>
          <Area values={[...coming].reverse().map(r => Number(r.total_amount || 0))} label="Order totals, oldest to newest" />
        </StatCard>
      </StatRow>

      <Board
        title="Deliveries"
        filters={<FilterPills label="Filter by status" value={status} onChange={setStatus} options={STATUSES.map(s => ({ value: s, label: s.replace(/_/g, ' ') || 'All', count: count(s) }))} />}
        list={list}
        rows={rows}
        rowKey={r => r.id}
        onOpen={r => setOpenId(r.id)}
        emptyTitle="Nothing on its way"
        emptyText="POs appear here once the supplier confirms them."
        row={r => ({
          name: r.request?.product_name || r.po_number,
          sub: `${r.supplier?.name || 'No supplier'} · ${r.po_number}`,
          value: shortDate(r.expected_delivery),
          badge: r.status !== 'closed' && receiptProgress(r) === 'partial' ? <StatusBadge dark tone="amber" label="partly received" /> : <StatusBadge dark status={r.status} />,
        })}
        detail={r => {
          const ordered = sum(r, 'quantity');
          const received = sum(r, 'received_quantity');
          const complete = receiptProgress(r) === 'full';
          const closed = r.status === 'closed'; // part arrived, the rest was cancelled
          return (
            <>
              <PanelHead
                over={<span className="font-semibold">{r.po_number}</span>}
                badges={<><StatusBadge dark status={r.status} /><InvoiceBadge status={r.invoice_status} /></>}
                title={r.request?.product_name || r.po_number}
                name={r.supplier?.name || 'No supplier'}
                side={r.supplier?.city}
              />
              <Journey steps={STEPS} at={Math.max(0, ['confirmed', 'dispatched', 'out_for_delivery', 'delivered'].indexOf(r.status))} done={DONE.includes(r.status)} />
              <Tiles
                items={[
                  ['Ordered', num(ordered)],
                  ['Received', num(received)],
                  [complete || closed ? 'Planned for' : `Expected ${dueText(r.expected_delivery)}`, shortDate(r.expected_delivery)],
                  ['Total', inr(r.total_amount)],
                ]}
              />
              <div className="mt-5">
                <div className="h-3 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${ordered ? Math.min(100, (received / ordered) * 100) : 0}%` }} /></div>
                <p className="mt-2 text-sm text-white/90">{complete ? 'Everything is in the store.' : closed ? `${num(Math.max(0, ordered - received))} did not come. The rest is cancelled.` : `${num(Math.max(0, ordered - received))} still to come.`}</p>
              </div>
              <PanelFoot text={closed ? 'Closed. Open it to order the missing ones again.' : complete ? 'All received. Open it to see the receipts and the invoice.' : NEXT[r.status]}>
                <PanelButton onClick={() => setOpenId(r.id)}>{complete || closed ? 'See receipts' : 'Track or receive'}</PanelButton>
              </PanelFoot>
            </>
          );
        }}
      />
      <DeliveryDrawer poId={openId} onClose={() => setOpenId(null)} onChanged={reload} goTo={goTo} />
    </>
  );
}
