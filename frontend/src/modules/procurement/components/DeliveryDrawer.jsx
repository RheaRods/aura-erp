import React, { useEffect, useState } from 'react';
import { ScanLine, Star } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Drawer, DetailList, Section, StatusBadge, Button, ErrorNote, Notice, Field, ItemStatus, SellingPrice, inputClass } from './ui';
import InvoiceSection from './InvoiceSection';
import { openBillScan } from '../../../lib/billScan';
import { Journey } from './board';
import { date, dateTime, inr, num, receiptProgress } from '../utils/format';

const STEPS = ['confirmed', 'dispatched', 'out_for_delivery', 'delivered'];
// 'delivered' is never set by hand: it comes from Receive goods, so the bill is checked against real numbers.
const NEXT = { confirmed: ['dispatched', 'out_for_delivery'], dispatched: ['out_for_delivery'] };
const RECEIVABLE = ['confirmed', 'dispatched', 'out_for_delivery', 'delivered'];

/** Delivery status + goods receipt with review for one confirmed PO. */
export default function DeliveryDrawer({ poId, onClose, onChanged, goTo }) {
  const open = Boolean(poId);
  const detail = useApi(opts => procurementApi.getPurchaseOrder(poId, opts), [poId], { enabled: open });
  const po = detail.data?.purchase_order;
  const [cancelled, setCancelled] = useState(null); // what happened after "it isn't coming"
  useEffect(() => setCancelled(null), [poId]);
  const refresh = () => { detail.reload(); onChanged?.(); };
  // The bill usually comes with the goods, so it can be scanned from Receive goods and from Invoice.
  // Accounts checks it against this order and what was received (a bill for goods not yet received is held there).
  const scanBill = po && (() => openBillScan({
    supplierId: po.supplier_id ?? po.supplier?.supplier_id, poId: po.id, poNumber: po.po_number, supplierName: po.supplier?.name,
  }));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title={po ? `${po.po_number} · ${po.supplier?.name || ''}` : 'Delivery'}
      subtitle={po && (
        <span className="inline-flex gap-1.5">
          <StatusBadge status={po.status} />
          {po.status !== 'closed' && receiptProgress(po) === 'partial' && <StatusBadge tone="amber" label="partially received" />}
        </span>
      )}
    >
      {detail.error && <ErrorNote>{detail.error}</ErrorNote>}
      {detail.loading && !po && <p className="text-sm text-ink-500">Loading…</p>}
      {po && (
        <>
          <Section title="Delivery">
            <Journey dark={false} steps={STEPS.map(s => s[0].toUpperCase() + s.slice(1).replace(/_/g, ' '))} at={STEPS.indexOf(po.status)} done={['delivered', 'closed'].includes(po.status)} />
            {RECEIVABLE.includes(po.status) && receiptProgress(po) === 'partial' && (
              <div className="mt-3">
                <Notice>
                  Partially received: {po.lines.map(l => `${num(l.received_quantity)} of ${num(l.quantity)} ${l.item_description}`).join('; ')}.
                  The PO stays out for delivery until every line is fully received.
                </Notice>
              </div>
            )}
            <div className="mt-3">
              <DetailList items={[['Expected', date(po.expected_delivery)], [po.lines.length > 1 ? 'Items' : 'Product', po.lines.length > 1 ? po.lines.map(l => `${num(l.quantity)} ${l.item_description}`).join(', ') : po.request?.product_name], ['Total', inr(po.total_amount)], po.cancellation_reason && ['Why cancelled', po.cancellation_reason]]} />
            </div>
            <DeliveryActions key={po.status} po={po} onDone={refresh} />
          </Section>

          {cancelled && <CancelResult result={cancelled} po={po} goTo={goTo} />}
          <StillNeeded po={po} goTo={goTo} promises={detail.data.supplier_promises} />

          {po.request?.request_type === 'new_item' && (po.goods_receipts || []).length > 0 && <NewItemSection po={po} onDone={refresh} />}

          {RECEIVABLE.includes(po.status) && <ReceiptForm key={`${po.id}-${(po.goods_receipts || []).length}`} po={po} onDone={refresh} onScanBill={scanBill} />}

          <NotComing key={`${po.id}-${po.status}`} po={po} onDone={res => { setCancelled(res); refresh(); }} />

          <Section title="Receipts">
            {(po.goods_receipts || []).length === 0 ? (
              <p className="text-sm text-ink-500">Nothing received yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {po.goods_receipts.map(g => (
                  <li key={g.id} className="border border-ink-200 rounded-2xl p-3">
                    <div className="flex justify-between gap-2">
                      <span><b>{num(g.quantity_received)}</b> received · {num(g.quantity_accepted)} accepted{Number(g.damaged_qty) > 0 && ` · ${num(g.damaged_qty)} damaged`}</span>
                      <span className="text-ink-500">{date(g.received_date)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 items-center">
                      <StatusBadge status={g.condition} tone={g.condition === 'good' ? 'green' : 'amber'} label={g.condition?.replace('_', ' ')} />
                      {g.wrong_brand && <StatusBadge tone="red" label="wrong brand" />}
                      {g.is_over_receipt && <StatusBadge tone="amber" label="over-receipt" />}
                      {g.rating && <span className="text-xs text-ink-600">{'★'.repeat(g.rating)}{'☆'.repeat(5 - g.rating)}</span>}
                    </div>
                    {g.review_comments && <p className="text-ink-600 mt-1">“{g.review_comments}”</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {po.status !== 'cancelled' && (
            <InvoiceSection
              invoices={detail.data.invoices}
              onScan={scanBill}
            />
          )}
          <p className="text-xs text-ink-500 mt-4">Created {dateTime(po.created_at)}</p>
        </>
      )}
    </Drawer>
  );
}

/** The order is finished, but some goods were missing or damaged: one click starts a request for them. */
function StillNeeded({ po, goTo, promises }) {
  const finished = po.status === 'closed' || (RECEIVABLE.includes(po.status) && receiptProgress(po) === 'full');
  if (!finished) return null;
  const short = po.lines
    .map(l => {
      const receipts = (po.goods_receipts || []).filter(g => g.po_line_id === l.id);
      const good = receipts.reduce((s, g) => s + Number(g.quantity_accepted || 0), 0);
      return { line: l, missing: Math.max(0, Number(l.quantity) - Number(l.received_quantity)), need: Math.round((Number(l.quantity) - good) * 10000) / 10000 };
    })
    .filter(x => x.need > 0);
  if (!short.length) return null;
  return (
    <Section title="You still need">
      <ul className="space-y-3">
        {short.map(({ line, missing, need }) => {
          const bad = Math.round((need - missing) * 10000) / 10000;
          const why = [missing > 0 && `${num(missing)} did not come`, bad > 0 && `${num(bad)} not accepted`].filter(Boolean).join(', ');
          const canOrder = line.product_id && (!line.product?.status || line.product.status === 'active');
          // What the supplier already promised to bring for free, from the Accounts case on this line.
          const p = promises?.[line.id];
          const free = Math.min(need, Number(p?.promised || 0));
          const toOrder = Math.round((need - free) * 10000) / 10000;
          const by = p?.dates?.length ? ` by ${p.dates.map(date).join(', ')}` : '';
          const asking = p?.asking?.length > 0;
          const who = po.supplier?.name || 'The supplier';
          const unit = line.product?.unit_of_measure || '';
          return (
            <li key={line.id} className="rounded-2xl bg-ink-50 p-4">
              <p className="font-bold text-ink-900">{num(need)} {unit} {line.item_description}</p>
              <p className="text-sm text-ink-500">{why}</p>

              {/* where the missing goods stand, one line each */}
              <ul className="mt-3 space-y-1.5 text-sm">
                {free > 0 && (
                  <li className="flex gap-2 text-ink-700">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    <span><b>{num(free)}</b> coming free from {who}{by}. Case {p.cases.join(', ')} in Accounts tracks them.</span>
                  </li>
                )}
                {asking && (
                  <li className="flex gap-2 text-ink-700">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                    <span>Accounts has asked {who} to replace them (case {p.asking.join(', ')}). No answer yet.</span>
                  </li>
                )}
                {toOrder > 0 && (
                  <li className="flex gap-2 text-ink-700">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-iris-500" />
                    <span><b>{num(toOrder)}</b> still to order{free > 0 ? ', after the free ones' : ''}.</span>
                  </li>
                )}
              </ul>

              {toOrder > 0 ? (
                <div className="mt-3">
                  <Button
                    variant={asking ? undefined : 'primary'}
                    disabled={!canOrder}
                    onClick={() => goTo('requests', { orderAgain: { product_id: line.product_id, product_name: line.item_description, quantity: toOrder, po_number: po.po_number, reason: `From ${po.po_number}: ${why}` } })}
                  >
                    Order {num(toOrder)} again
                  </Button>
                  <p className="mt-1.5 text-sm text-ink-500">
                    {!canOrder
                      ? 'You can order it again once it is active in the item master.'
                      : asking
                        ? `Better to wait for their answer: if ${who} replaces them for free, you don't need a new order. This button starts a new request for ${num(toOrder)}, which you pay for.`
                        : `Starts a new request for ${num(toOrder)}, filled in for you. You pick the supplier in Vendor Ranking, and it is a new order you pay for.`}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-sm text-ink-500">Nothing to order: {who} is replacing all of them, so ordering again would make you pay twice.</p>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** The supplier won't bring the rest, or never came at all. */
function NotComing({ po, onDone }) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const cancel = useMutation(() => procurementApi.cancelRest(po.id, { comment: comment.trim() }));
  const missing = po.lines.reduce((s, l) => s + Math.max(0, Number(l.quantity) - Number(l.received_quantity)), 0);
  if (!RECEIVABLE.includes(po.status) || missing <= 0) return null;
  const some = (po.goods_receipts || []).length > 0;
  return (
    <Section title={some ? 'Is the rest not coming?' : 'Did it never arrive?'}>
      {!open ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex-1 basis-60 text-sm text-ink-600">
            {some ? `Cancel the missing ${num(missing)} and close this order.` : 'Cancel this order and go to the next supplier.'}
          </p>
          <Button onClick={() => setOpen(true)}>{some ? 'Cancel the rest' : 'Cancel order'}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Notice>We don't email the supplier about this. Tell {po.supplier?.name || 'them'} yourself{po.supplier?.phone ? <>: <b>{po.supplier.phone}</b></> : ''}. You can't undo this.</Notice>
          <Field label="Why?" required error={cancel.fieldErrors.comment}>
            <input autoFocus value={comment} onChange={e => setComment(e.target.value)} maxLength={1000} placeholder="e.g. They ran out of stock" className={inputClass} />
          </Field>
          {cancel.error && !cancel.fieldErrors.comment && <ErrorNote>{cancel.error}</ErrorNote>}
          <div className="flex gap-2">
            <Button
              variant="danger"
              busy={cancel.busy}
              disabled={comment.trim().length < 3}
              onClick={async () => {
                const res = await cancel.run();
                if (res) onDone(res);
              }}
            >
              {some ? `Cancel the missing ${num(missing)}` : 'Cancel this order'}
            </Button>
            <Button onClick={() => setOpen(false)}>Keep waiting</Button>
          </div>
        </div>
      )}
    </Section>
  );
}

/** What comes after cancelling: nothing, the next supplier, or a new top 3. */
function CancelResult({ result, po, goTo }) {
  const next = result.fallback_po;
  if (result.purchase_order.status === 'closed') return <div className="mt-3" role="status"><Notice tone="green">The rest is cancelled and the order is closed.</Notice></div>;
  return (
    <div className="mt-3 space-y-2" role="status">
      <Notice tone={next ? 'green' : 'amber'}>
        {next
          ? <>Order cancelled. The next supplier's order, <b>{next.po_number}</b>, is {next.status === 'draft' ? 'ready to check and send' : 'waiting for approval'}.</>
          : 'Order cancelled. There is no other supplier in your top 3, so choose new ones.'}
      </Notice>
      {next
        ? <Button variant="primary" onClick={() => goTo('orders', next.id)}>Open {next.po_number}</Button>
        : <Button variant="primary" onClick={() => goTo('ranking', po.procurement_request_id)}>Choose suppliers</Button>}
    </div>
  );
}

/** First delivery of a new item: a manager adds it to the item master with one click. Afterwards: what is still missing on it. */
function NewItemSection({ po, onDone }) {
  const request = po.request;
  const pending = !request.product_id;
  const product = po.lines.find(l => l.product)?.product;
  const preview = useApi(opts => procurementApi.getItemMasterPreview(request.id, opts), [request.id], { enabled: pending });
  const add = useMutation(() => procurementApi.addToItemMaster(request.id));

  if (!pending) {
    if (!product) return null;
    return (
      <Section title="Item master">
        <DetailList
          items={[
            ['Item', `${product.product_name} (${product.sku})`],
            ['Selling price', <SellingPrice key="price" product={product} />],
            ['Reorder level', product.reorder_level ?? 'Not set'],
            ['Status', <ItemStatus key="status" product={product} />],
          ]}
        />
        {(product.selling_price == null || product.reorder_level == null) && (
          <p className="text-xs text-ink-500 mt-2">The Inventory owner still has to complete this item.</p>
        )}
      </Section>
    );
  }

  const p = preview.data;
  const link = p?.action === 'link';
  const item = link ? p.existing : p?.item;
  return (
    <Section title={link ? 'Link to item master' : 'Add to item master'}>
      {preview.error && <ErrorNote>{preview.error}</ErrorNote>}
      {preview.loading && !p && <p className="text-sm text-ink-500">Loading…</p>}
      {p && (
        <div className="space-y-3">
          <Notice tone="blue">
            {link
              ? 'This item is already in the item master (same name, brand and unit), so it will be linked, not added again.'
              : "First delivery of a new item. Add it so its deliveries count towards the supplier's history. It can be reordered once it's active."}
          </Notice>
          <DetailList
            items={[
              ['Name', item.product_name],
              ['Category', item.category],
              ['Brand', item.brand],
              ['Unit', item.unit_of_measure],
              ['SKU', item.sku],
              ['Selling price', link ? <SellingPrice key="price" product={item} /> : 'Empty, set by the Inventory owner'],
              ['Reorder level', link ? item.reorder_level ?? 'Not set' : 'Empty, set by the Inventory owner'],
              ['Status', <ItemStatus key="status" product={item} />],
            ]}
          />
          {add.error && <ErrorNote>{add.error}</ErrorNote>}
          <Button variant="primary" busy={add.busy} disabled={!p.can_confirm} onClick={async () => (await add.run()) && onDone()}>
            {link ? 'Link to this item' : 'Add to item master'}
          </Button>
          {!p.can_confirm && <p className="text-xs text-ink-500">A manager has to confirm this.</p>}
        </div>
      )}
    </Section>
  );
}


/** Manual delivery status, only until the first goods receipt; after that receipts drive it. */
function DeliveryActions({ po, onDone }) {
  const move = useMutation(status => procurementApi.updateDeliveryStatus(po.id, { status }));
  const next = NEXT[po.status] || [];
  const locked = (po.goods_receipts || []).length > 0;
  if (locked || !RECEIVABLE.includes(po.status)) return null;
  const arrived = () => {
    const form = document.getElementById('receive-goods');
    form?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form?.querySelector('input')?.focus({ preventScroll: true });
  };
  return (
    <div className="mt-3 space-y-2">
      {move.error && <ErrorNote>{move.error}</ErrorNote>}
      {/* title sits on a wrapper: disabled buttons don't reliably show tooltips */}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={arrived}>It has arrived: count the goods</Button>
        {next.map(s => (
          <Button key={s} busy={move.busy} onClick={async () => (await move.run(s)) && onDone()}>
            Mark {s.replace(/_/g, ' ')}
          </Button>
        ))}
      </div>
      <p className="text-xs text-ink-500">The order becomes delivered once you save what arrived. Accounts checks the bill against those numbers.</p>
    </div>
  );
}

/** Goods receipt + delivery review for one line. Saving also writes supplier history. */
function ReceiptForm({ po, onDone, onScanBill }) {
  const open = po.lines.filter(l => Number(l.received_quantity) < Number(l.quantity));
  const [lineId, setLineId] = useState(open[0]?.id || po.lines[0]?.id || '');
  const line = po.lines.find(l => l.id === lineId);
  const outstanding = line ? Math.max(0, Number(line.quantity) - Number(line.received_quantity)) : 0;
  const [f, setF] = useState({ quantity_received: '', quantity_accepted: '', condition: 'good', damaged_qty: '0', wrong_brand: false, rating: 0, review_comments: '' });
  useEffect(() => setF(x => ({ ...x, quantity_received: outstanding ? String(outstanding) : '' })), [lineId, outstanding]);
  const save = useMutation(body => procurementApi.recordReceipt(po.id, body));
  const set = k => e => {
    setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    ['quantity_received', 'quantity_accepted', 'damaged_qty', 'condition'].includes(k) // these are checked together
      ? ['quantity_received', 'quantity_accepted', 'damaged_qty', 'condition'].forEach(save.clearField)
      : save.clearField(k);
  };
  const err = k => save.fieldErrors[k];
  const good = Math.max(0, Number(f.quantity_received || 0) - Number(f.damaged_qty || 0)); // what a blank "accepted" means

  const submit = async () => {
    const res = await save.run({
      po_line_id: lineId,
      quantity_received: Number(f.quantity_received),
      quantity_accepted: f.quantity_accepted === '' ? null : Number(f.quantity_accepted),
      condition: f.condition,
      damaged_qty: Number(f.damaged_qty || 0),
      wrong_brand: f.wrong_brand,
      rating: f.rating || null,
      review_comments: f.review_comments || null,
    });
    if (res) onDone();
  };

  if (!line) return null;
  return (
    <Section id="receive-goods" title="Receive goods" action={onScanBill && <Button onClick={onScanBill}><ScanLine className="w-4 h-4" /> Scan the bill</Button>}>
      {open.length === 0 && <Notice tone="green">Everything on this PO has been received. You can still record an extra delivery.</Notice>}
      <div className="space-y-3 mt-2">
        {po.lines.length > 1 && (
          <Field label="Line">
            <select value={lineId} onChange={e => setLineId(e.target.value)} className={inputClass}>
              {po.lines.map(l => <option key={l.id} value={l.id}>{l.item_description} ({num(l.received_quantity)}/{num(l.quantity)})</option>)}
            </select>
          </Field>
        )}
        <p className="text-sm text-ink-600">{line.item_description}: ordered {num(line.quantity)}, received so far {num(line.received_quantity)}.</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Qty received" required error={err('quantity_received')}>
            <input type="number" min="0" step="any" value={f.quantity_received} onChange={set('quantity_received')} className={inputClass} />
          </Field>
          <Field label="Qty accepted" error={err('quantity_accepted')} hint={`Blank = ${num(good)} (received minus damaged)`}>
            <input type="number" min="0" step="any" value={f.quantity_accepted} onChange={set('quantity_accepted')} className={inputClass} />
          </Field>
          <Field label="Damaged qty" error={err('damaged_qty')}>
            <input type="number" min="0" step="any" value={f.damaged_qty} onChange={set('damaged_qty')} className={inputClass} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 items-end">
          <Field label="Condition" required error={err('condition')}>
            <select value={f.condition} onChange={set('condition')} className={inputClass}>
              <option value="good">Good</option>
              <option value="partially_damaged">Partially damaged</option>
              <option value="damaged">Damaged</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm text-ink-700 pb-2">
            <input type="checkbox" checked={f.wrong_brand} onChange={set('wrong_brand')} className="w-4 h-4" /> Wrong brand delivered
          </label>
        </div>
        <Field label="Your rating of this delivery" error={err('rating')}>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" role="radio" aria-checked={f.rating === n} onClick={() => setF(x => ({ ...x, rating: x.rating === n ? 0 : n }))} className="p-0.5" aria-label={`${n} star${n > 1 ? 's' : ''}`}>
                <Star className={`w-6 h-6 ${n <= f.rating ? 'fill-amber-400 text-amber-400' : 'text-ink-300'}`} />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Comments" error={err('review_comments')}>
          <textarea rows={2} value={f.review_comments} onChange={set('review_comments')} placeholder="e.g. 2 cartons crushed, rest fine" className={inputClass} />
        </Field>
        {save.error && !Object.keys(save.fieldErrors).length && <ErrorNote>{save.error}</ErrorNote>}
        <Button variant="primary" busy={save.busy} onClick={submit}>Save receipt</Button>
      </div>
    </Section>
  );
}
