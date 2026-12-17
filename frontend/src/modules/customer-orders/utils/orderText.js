// Words for customer orders: one place, so the tab, the drawers and the
// numbers all say the same thing. Status names come from the B2C1 tables.

export const STATUS = {
  ordered: { label: 'Waiting for approval', tone: 'amber' },
  confirmed: { label: 'Approved', tone: 'blue' },
  ready_for_pickup: { label: 'Ready to collect', tone: 'blue' },
  out_for_delivery: { label: 'On the way', tone: 'blue' },
  delivered: { label: 'Delivered', tone: 'green' },
  not_delivered: { label: 'Not delivered', tone: 'red' },
  rejected: { label: 'Rejected', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'slate' },
};

export const statusLabel = (order) =>
  order.status === 'delivered' && order.fulfilment_type === 'pickup' ? 'Collected' : STATUS[order.status]?.label || order.status;

export const statusTone = (status) => STATUS[status]?.tone || 'slate';

/** Filter pills, in the order a manager works through them. */
export const FILTERS = [
  { value: '', label: 'All' },
  { value: 'ordered', label: 'Waiting' },
  { value: 'confirmed', label: 'Approved' },
  { value: 'out_for_delivery', label: 'Delivering' }, // one word: the pills capitalise every word
  { value: 'delivered', label: 'Done' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const PAYMENT = { cod: 'Cash on delivery', pos_instore: 'Pay at the store' };
export const FULFILMENT = { delivery: 'Delivery', pickup: 'Pickup' };

const STEPS = {
  delivery: ['Placed', 'Approved', 'On the way', 'Delivered'],
  pickup: ['Placed', 'Approved', 'Ready', 'Collected'],
};
const STEP_AT = { ordered: 0, confirmed: 1, out_for_delivery: 2, ready_for_pickup: 2, not_delivered: 2, delivered: 3 };

/** Steps for the Journey, or null when the order stopped (rejected, cancelled). */
export function journeyOf(order) {
  if (!(order.status in STEP_AT)) return null;
  return { steps: STEPS[order.fulfilment_type] || STEPS.delivery, at: STEP_AT[order.status], done: order.status === 'delivered' };
}

/** "Next: ..." line under the purple panel. canDecide: the person may approve. */
export function nextText(order, canDecide) {
  switch (order.status) {
    case 'ordered':
      return canDecide ? 'Next: check the items are on the shelf, then approve or reject.' : 'Waiting for a manager to approve it.';
    case 'confirmed':
      return order.fulfilment_type === 'pickup' ? 'Next: pack it and keep it at the counter.' : 'Next: pack it for delivery.';
    case 'ready_for_pickup':
      return 'Waiting for the customer to collect and pay.';
    case 'out_for_delivery':
      return 'On the way to the customer.';
    case 'not_delivered':
      return 'The delivery failed. A manager decides whether to try again.';
    case 'delivered':
      return 'Done.';
    case 'rejected':
      return order.reject_reason ? `Rejected: ${order.reject_reason}` : 'Rejected.';
    case 'cancelled':
      return 'The customer cancelled it.';
    default:
      return '';
  }
}

/** "45 min", "1 h 20 min", "2 days" */
export function waitedText(minutes) {
  const m = Math.max(0, Math.round(minutes || 0));
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  const d = Math.floor(m / (60 * 24));
  return d === 1 ? '1 day' : `${d} days`;
}

const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Today: "10:15 am". Other days: "9 Dec, 10:15 am". */
export function placedText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? timeFmt.format(d) : dayTimeFmt.format(d);
}

export const itemsText = (n) => (n === 1 ? '1 item' : `${n} items`);
