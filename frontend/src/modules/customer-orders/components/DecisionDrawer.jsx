import React, { useEffect, useState } from 'react';
import { Button, DetailList, Drawer, ErrorNote, Field, Section, inputClass } from '@/modules/procurement/components/ui';
import { inr } from '@/modules/procurement/utils/format';
import customerOrdersApi from '../api/customerOrdersApi';
import { FULFILMENT, PAYMENT, itemsText } from '../utils/orderText';

const QUICK_REASONS = [
  'An item is out of stock today.',
  "We can't deliver to this address.",
  'The order looks like a mistake. Please call the store.',
];

/**
 * Asks before approving or rejecting a customer order. Neither can be undone,
 * so the manager always sees what they are deciding first.
 * mode: 'approve' | 'reject'. onDone(message) after it is saved.
 * onChanged(): someone else changed the order meanwhile; reload the list.
 */
export default function DecisionDrawer({ mode, order, onClose, onDone, onChanged }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const open = Boolean(mode && order);
  const rejecting = mode === 'reject';

  useEffect(() => {
    setReason('');
    setError(null);
    setBusy(false);
  }, [mode, order?.order_id]);

  if (!open) return null;

  const who = order.contact_name || order.customer?.name || 'the customer';
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      if (rejecting) await customerOrdersApi.reject(order.order_id, reason.trim());
      else await customerOrdersApi.approve(order.order_id);
      onDone(rejecting ? `Order #${order.order_id} rejected. ${who} will see why in the app.` : `Order #${order.order_id} approved. ${who} will see it's confirmed.`);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      title={rejecting ? `Reject order #${order.order_id}?` : `Approve order #${order.order_id}?`}
      subtitle={`For ${who}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          {rejecting ? (
            <Button variant="danger" busy={busy} disabled={!reason.trim()} onClick={send}>Reject order</Button>
          ) : (
            <Button variant="primary" busy={busy} onClick={send}>Approve order</Button>
          )}
        </>
      }
    >
      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
      <Section title="The order">
        <DetailList
          items={[
            ['Total', inr(order.total_amount)],
            ['Items', itemsText(order.item_count ?? order.items?.length ?? 0)],
            ['How', FULFILMENT[order.fulfilment_type]],
            ['Payment', PAYMENT[order.payment_method]],
          ]}
        />
      </Section>
      {rejecting ? (
        <Section title="Why are you rejecting it?">
          <Field label="Reason" required hint="The customer sees this in the app. The stock goes back on the shelf.">
            <textarea className={`${inputClass} min-h-[6rem]`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: Brown bread is out of stock today." autoFocus />
          </Field>
          <div className="flex flex-wrap gap-2 mt-3">
            {QUICK_REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className="px-3 py-1.5 rounded-full text-[13px] font-semibold bg-iris-50 text-iris-700 hover:bg-iris-100">
                {r}
              </button>
            ))}
          </div>
        </Section>
      ) : (
        <Section title="What happens next">
          <p className="text-[15px] text-ink-600">
            The order is confirmed and {who} sees it in the app. The stock stays kept aside for it until it is{' '}
            {order.fulfilment_type === 'pickup' ? 'collected' : 'delivered'}. You can't undo this.
          </p>
        </Section>
      )}
    </Drawer>
  );
}
