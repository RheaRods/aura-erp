import React, { useEffect, useState } from 'react';
import { Star, Check } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Drawer, DetailList, Section, StatusBadge, Button, ErrorNote, Notice, Field, ItemStatus, SellingPrice, inputClass } from './ui';
import InvoiceSection from './InvoiceSection';
import { date, dateTime, inr, num, receiptProgress } from '../utils/format';

const STEPS = ['confirmed', 'dispatched', 'out_for_delivery', 'delivered'];
const NEXT = { confirmed: ['dispatched', 'out_for_delivery', 'delivered'], dispatched: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'] };
const RECEIVABLE = ['confirmed', 'dispatched', 'out_for_delivery', 'delivered'];

/** Delivery status + goods receipt with review for one confirmed PO. */
export default function DeliveryDrawer({ poId, onClose, onChanged }) {
  const open = Boolean(poId);
  const detail = useApi(opts => procurementApi.getPurchaseOrder(poId, opts), [poId], { enabled: open });
  const po = detail.data?.purchase_order;
  const refresh = () => { detail.reload(); onChanged?.(); };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title={po ? `${po.po_number} · ${po.supplier?.name || ''}` : 'Delivery'}
      subtitle={po && (
        <span className="inline-flex gap-1.5">
          <StatusBadge status={po.status} />
          {receiptProgress(po) === 'partial' && <StatusBadge tone="amber" label="partially received" />}
        </span>
      )}
    >
      {detail.error && <ErrorNote>{detail.error}</ErrorNote>}
      {detail.loading && !po && <p className="text-sm text-slate-400">Loading…</p>}
      {po && (
        <>
          <Section title="Delivery">
            <Stepper status={po.status} />
            {receiptProgress(po) === 'partial' && (
              <div className="mt-3">
                <Notice>
                  Partially received: {po.lines.map(l => `${num(l.received_quantity)} of ${num(l.quantity)} ${l.item_description}`).join('; ')}.
                  The PO stays out for delivery until every line is fully received.
                </Notice>
              </div>
            )}
            <div className="mt-3">
              <DetailList items={[['Expected', date(po.expected_delivery)], ['Product', po.request?.product_name], ['Total', inr(po.total_amount)]]} />
            </div>
            <DeliveryActions key={po.status} po={po} onDone={refresh} />
          </Section>

          {po.request?.request_type === 'new_item' && (po.goods_receipts || []).length > 0 && <NewItemSection po={po} onDone={refresh} />}

          {RECEIVABLE.includes(po.status) && <ReceiptForm key={`${po.id}-${(po.goods_receipts || []).length}`} po={po} onDone={refresh} />}

          <Section title="Receipts">
            {(po.goods_receipts || []).length === 0 ? (
              <p className="text-sm text-slate-500">Nothing received yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {po.goods_receipts.map(g => (
                  <li key={g.id} className="border border-slate-200 rounded-lg p-3">
                    <div className="flex justify-between gap-2">
                      <span><b>{num(g.quantity_received)}</b> received · {num(g.quantity_accepted)} accepted{Number(g.damaged_qty) > 0 && ` · ${num(g.damaged_qty)} damaged`}</span>
                      <span className="text-slate-400">{date(g.received_date)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 items-center">
                      <StatusBadge status={g.condition} tone={g.condition === 'good' ? 'green' : 'amber'} label={g.condition?.replace('_', ' ')} />
                      {g.wrong_brand && <StatusBadge tone="red" label="wrong brand" />}
                      {g.is_over_receipt && <StatusBadge tone="amber" label="over-receipt" />}
                      {g.rating && <span className="text-xs text-slate-600">{'★'.repeat(g.rating)}{'☆'.repeat(5 - g.rating)}</span>}
                    </div>
                    {g.review_comments && <p className="text-slate-600 mt-1">“{g.review_comments}”</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <InvoiceSection invoices={detail.data.invoices} />
          <p className="text-xs text-slate-400 mt-4">Created {dateTime(po.created_at)}</p>
        </>
      )}
    </Drawer>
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
          <p className="text-xs text-slate-500 mt-2">The Inventory owner still has to complete this item.</p>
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
      {preview.loading && !p && <p className="text-sm text-slate-400">Loading…</p>}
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
          {!p.can_confirm && <p className="text-xs text-slate-500">A manager has to confirm this.</p>}
        </div>
      )}
    </Section>
  );
}

function Stepper({ status }) {
  const at = STEPS.indexOf(status);
  return (
    <ol className="flex items-center gap-1 text-xs">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-1 flex-1">
          <span className={`flex items-center justify-center w-5 h-5 rounded-full ${i <= at ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}`}>
            {i <= at ? <Check className="w-3 h-3" /> : i + 1}
          </span>
          <span className={i <= at ? 'text-slate-900' : 'text-slate-400'}>{s.replace(/_/g, ' ')}</span>
          {i < STEPS.length - 1 && <span className="flex-1 h-px bg-slate-200 mx-1" />}
        </li>
      ))}
    </ol>
  );
}

const RECEIPT_LOCK = 'Status follows received quantities';

/** Manual delivery status, only until the first goods receipt; after that receipts drive it. */
function DeliveryActions({ po, onDone }) {
  const move = useMutation(status => procurementApi.updateDeliveryStatus(po.id, { status }));
  const next = NEXT[po.status] || [];
  const locked = (po.goods_receipts || []).length > 0;
  if (!next.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {move.error && <ErrorNote>{move.error}</ErrorNote>}
      {/* title sits on a wrapper: disabled buttons don't reliably show tooltips */}
      <div className="flex flex-wrap gap-2" title={locked ? RECEIPT_LOCK : undefined}>
        {next.map((s, i) => (
          <Button
            key={s}
            variant={i === 0 ? 'primary' : 'secondary'}
            busy={move.busy}
            disabled={locked}
            aria-describedby={locked ? 'receipt-lock-note' : undefined}
            onClick={async () => (await move.run(s)) && onDone()}
          >
            Mark {s.replace(/_/g, ' ')}
          </Button>
        ))}
      </div>
      {locked && <p id="receipt-lock-note" className="text-xs text-slate-500">{RECEIPT_LOCK}: goods have been received, so the status updates from the receipts.</p>}
    </div>
  );
}

/** Goods receipt + delivery review for one line. Saving also writes supplier history. */
function ReceiptForm({ po, onDone }) {
  const open = po.lines.filter(l => Number(l.received_quantity) < Number(l.quantity));
  const [lineId, setLineId] = useState(open[0]?.id || po.lines[0]?.id || '');
  const line = po.lines.find(l => l.id === lineId);
  const outstanding = line ? Math.max(0, Number(line.quantity) - Number(line.received_quantity)) : 0;
  const [f, setF] = useState({ quantity_received: '', quantity_accepted: '', condition: 'good', damaged_qty: '0', wrong_brand: false, rating: 0, review_comments: '' });
  useEffect(() => setF(x => ({ ...x, quantity_received: outstanding ? String(outstanding) : '' })), [lineId, outstanding]);
  const save = useMutation(body => procurementApi.recordReceipt(po.id, body));
  const set = k => e => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const err = k => save.fieldErrors[k];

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
    <Section title="Receive goods">
      {open.length === 0 && <Notice tone="green">Everything on this PO has been received. You can still record an extra delivery.</Notice>}
      <div className="space-y-3 mt-2">
        {po.lines.length > 1 && (
          <Field label="Line">
            <select value={lineId} onChange={e => setLineId(e.target.value)} className={inputClass}>
              {po.lines.map(l => <option key={l.id} value={l.id}>{l.item_description} ({num(l.received_quantity)}/{num(l.quantity)})</option>)}
            </select>
          </Field>
        )}
        <p className="text-sm text-slate-600">{line.item_description}: ordered {num(line.quantity)}, received so far {num(line.received_quantity)}.</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Qty received" required error={err('quantity_received')}>
            <input type="number" min="0" step="any" value={f.quantity_received} onChange={set('quantity_received')} className={inputClass} />
          </Field>
          <Field label="Qty accepted" error={err('quantity_accepted')} hint="Blank = all received">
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
          <label className="flex items-center gap-2 text-sm text-slate-700 pb-2">
            <input type="checkbox" checked={f.wrong_brand} onChange={set('wrong_brand')} className="w-4 h-4" /> Wrong brand delivered
          </label>
        </div>
        <Field label="Your rating of this delivery" error={err('rating')}>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} type="button" role="radio" aria-checked={f.rating === n} onClick={() => setF(x => ({ ...x, rating: x.rating === n ? 0 : n }))} className="p-0.5" aria-label={`${n} star${n > 1 ? 's' : ''}`}>
                <Star className={`w-6 h-6 ${n <= f.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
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
