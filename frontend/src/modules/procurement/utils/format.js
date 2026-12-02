// Display helpers for the Procurement module (INR, dates, countdowns).

const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
});

export const inr = v => (v === null || v === undefined || v === '' ? '—' : inrFmt.format(Number(v)));
export const num = v => (v === null || v === undefined || v === '' ? '—' : numFmt.format(Number(v)));
export const date = v => (v ? dateFmt.format(new Date(v)) : '—');
export const dateTime = v => (v ? dateTimeFmt.format(new Date(v)) : '—');

/** "2h 14m left" / "overdue by 35m" for a deadline. */
export function countdown(deadline, now = Date.now()) {
  if (!deadline) return null;
  const diff = new Date(deadline).getTime() - now;
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3600000);
  const m = Math.floor((abs % 3600000) / 60000);
  const text = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return { overdue: diff < 0, text: diff < 0 ? `overdue by ${text}` : `${text} left` };
}

/** 'none' | 'partial' | 'full': how much of a PO's lines has been received. */
export function receiptProgress(po) {
  const lines = po?.lines || [];
  if (!lines.length) return 'none';
  const received = lines.reduce((s, l) => s + Number(l.received_quantity || 0), 0);
  if (received <= 0) return 'none';
  return lines.every(l => Number(l.received_quantity || 0) >= Number(l.quantity)) ? 'full' : 'partial';
}

/**
 * Supplier reply window per request priority, in business hours.
 * Display only: the backend (config procurement.reply_timeout_hours) decides.
 */
export const REPLY_HOURS = { urgent: 1, high: 2, medium: 3, low: 6 };
export const PRIORITY_LABELS = { urgent: 'Urgent', high: 'High', medium: 'Normal', low: 'Low' };

/** Today as YYYY-MM-DD in local time (for <input type="date"> min). */
export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** What a counter-offer / partial reply comes to: a missing price or quantity stays as ordered. */
export function offerOf(response, line) {
  const price = Number(response.counter_price ?? line?.unit_price ?? 0);
  const qty = Number(response.counter_qty ?? line?.quantity ?? 0);
  const kind = response.counter_qty != null ? 'Partial qty' : response.counter_price != null ? 'Counter-offer' : 'New delivery date';
  return { newTotal: price * qty, kind };
}
