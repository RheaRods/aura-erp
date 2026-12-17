import React from 'react';
import { Button, DetailList, Drawer, ErrorNote, LoadState, Notice, Section, StatusBadge, Table } from '@/modules/procurement/components/ui';
import { inr } from '@/modules/procurement/utils/format';
import customerOrdersApi from '../api/customerOrdersApi';
import { useLoad } from '../hooks/useLoad';
import { FULFILMENT, PAYMENT, placedText, statusLabel, statusTone } from '../utils/orderText';
import { StockNote } from './OrderPanel';

/**
 * Everything about one order, from the right. On phones and small screens this
 * is the only view of an order, so it carries the Approve and Reject buttons too.
 */
export default function OrderDrawer({ orderId, onClose, canDecide, onDecide }) {
  const open = orderId != null;
  const one = useLoad((opts) => customerOrdersApi.get(orderId, opts), [orderId], { enabled: open });
  const o = one.data;
  const waiting = o?.status === 'ordered';

  return (
    <Drawer
      open={open}
      title={`Order #${orderId ?? ''}`}
      subtitle={o && <StatusBadge tone={statusTone(o.status)} label={statusLabel(o)} />}
      onClose={onClose}
      footer={
        o && waiting && canDecide ? (
          <>
            <Button variant="danger" onClick={() => onDecide('reject', o)}>Reject</Button>
            <Button variant="primary" onClick={() => onDecide('approve', o)}>Approve</Button>
          </>
        ) : null
      }
    >
      <LoadState loading={one.loading} error={one.error} offline={false} empty={!o} emptyTitle="Loading the order">
        {o && (
          <>
            {waiting && !canDecide && <div className="mb-3"><Notice>Only a manager can approve or reject this order.</Notice></div>}
            {o.status === 'rejected' && o.reject_reason && <div className="mb-3"><ErrorNote>Rejected: {o.reject_reason}</ErrorNote></div>}
            <Section title="Customer">
              <DetailList
                items={[
                  ['Name', o.customer?.name || o.contact_name],
                  ['Phone', o.contact_phone ? <a className="text-iris-700 font-semibold" href={`tel:${o.contact_phone}`}>{o.contact_phone}</a> : null],
                  [FULFILMENT[o.fulfilment_type], o.fulfilment_type === 'pickup' ? 'Collects at the store' : o.delivery_address],
                  ['Payment', PAYMENT[o.payment_method]],
                  o.note && ['Note', o.note],
                  ['Placed', placedText(o.created_at)],
                ]}
              />
            </Section>
            <Section title="Items">
              <div className="-mx-4 sm:-mx-5">
                <Table
                  rowKey={(l) => l.product_id}
                  rows={o.items || []}
                  columns={[
                    { key: 'name', label: 'Item', render: (l) => <><span className="block font-semibold text-ink-900">{l.product_name}</span><StockNote line={l} /></> },
                    { key: 'qty', label: 'Qty', align: 'right', render: (l) => l.quantity },
                    { key: 'total', label: 'Amount', align: 'right', render: (l) => inr(l.line_total) },
                  ]}
                />
              </div>
              <div className="flex justify-between pt-3 mt-1 border-t border-ink-100 font-bold text-ink-900">
                <span>Total</span>
                <span className="tabular-nums">{inr(o.total_amount)}</span>
              </div>
            </Section>
            {o.history?.length > 0 && (
              <Section title="What happened">
                <ol className="space-y-3">
                  {o.history.map((h, i) => (
                    <li key={`${h.event_type}-${i}`} className="flex gap-3">
                      <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${i === 0 ? 'bg-iris-600' : 'bg-ink-200'}`} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink-900">{h.label}</span>
                        <span className="block text-[13px] text-ink-500">{[h.by, placedText(h.at)].filter(Boolean).join(' · ')}</span>
                        {h.note && <span className="block text-[13px] text-ink-600 mt-0.5">{h.note}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
          </>
        )}
      </LoadState>
    </Drawer>
  );
}
