import React, { useEffect, useState } from 'react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Drawer, DetailList, Section, StatusBadge, Button, ErrorNote, Notice, Field, inputClass } from './ui';
import { date, dateTime, inr, num } from '../utils/format';

const EDITABLE = ['draft', 'pending_approval', 'approved'];

/** One PO: details, editable lines (before sending), and the action for its current status. */
export default function PurchaseOrderDrawer({ poId, onClose, onChanged, onOpenPo }) {
  const open = Boolean(poId);
  const detail = useApi(opts => procurementApi.getPurchaseOrder(poId, opts), [poId], { enabled: open });
  const po = detail.data?.purchase_order;

  const refresh = () => {
    detail.reload();
    onChanged?.();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title={po ? `${po.po_number} · ${po.supplier?.name || 'No supplier'}` : 'Purchase order'}
      subtitle={po && <span className="inline-flex gap-1.5"><StatusBadge status={po.status} /><StatusBadge status={po.request?.priority} /></span>}
    >
      {detail.error && <ErrorNote>{detail.error}</ErrorNote>}
      {detail.loading && !po && <p className="text-sm text-slate-400">Loading…</p>}
      {po && (
        <>
          <Section title="Order">
            <DetailList
              items={[
                ['Request', po.request ? `${po.request.request_number} · ${po.request.product_name || ''}` : '—'],
                ['Supplier', po.supplier ? `${po.supplier.name}${po.supplier.city ? `, ${po.supplier.city}` : ''}` : '—'],
                ['Total', <b key="t">{inr(po.total_amount)}</b>],
                ['Approved amount', po.request ? inr(po.request.total_estimate) : '—'],
                ['Ordered', date(po.order_date)],
                ['Expected delivery', date(po.expected_delivery)],
                ['Approved by', po.approved_by ? `${detail.data.approved_by_name || 'Manager'} · ${dateTime(po.approved_at)}` : 'Not approved yet'],
                ['Created via', po.created_via],
                po.cancellation_reason && ['Reason', po.cancellation_reason],
              ]}
            />
          </Section>

          {EDITABLE.includes(po.status) ? <LinesEditor po={po} onSaved={refresh} /> : <LinesView po={po} />}

          <PoActions po={po} onDone={refresh} onOpenPo={onOpenPo} />
        </>
      )}
    </Drawer>
  );
}

function LinesView({ po }) {
  return (
    <Section title="Lines">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Item</th><th className="py-1 text-right">Qty</th><th className="py-1 text-right">Unit price</th><th className="py-1 text-right">Total</th><th className="py-1 text-right">Received</th></tr></thead>
        <tbody>
          {po.lines.map(l => (
            <tr key={l.id} className="border-t border-slate-100">
              <td className="py-1.5">{l.item_description}</td>
              <td className="py-1.5 text-right tabular-nums">{num(l.quantity)}</td>
              <td className="py-1.5 text-right tabular-nums">{inr(l.unit_price)}</td>
              <td className="py-1.5 text-right tabular-nums">{inr(l.line_total)}</td>
              <td className="py-1.5 text-right tabular-nums">{num(l.received_quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** Draft PO editing (before sending). Raising the total above the approval sends it back for approval. */
function LinesEditor({ po, onSaved }) {
  const [lines, setLines] = useState([]);
  const [expected, setExpected] = useState('');
  useEffect(() => {
    setLines(po.lines.map(l => ({ id: l.id, item: l.item_description, quantity: String(l.quantity), unit_price: String(l.unit_price) })));
    setExpected(po.expected_delivery || '');
  }, [po]);
  const save = useMutation(body => procurementApi.updatePurchaseOrder(po.id, body));
  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);
  const changed = expected !== (po.expected_delivery || '') ||
    lines.some(l => { const o = po.lines.find(x => x.id === l.id); return Number(o.quantity) !== Number(l.quantity) || Number(o.unit_price) !== Number(l.unit_price); });

  const onSave = async () => {
    const res = await save.run({
      expected_delivery: expected || null,
      lines: lines.map(l => ({ id: l.id, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
    });
    if (res) onSaved();
  };

  return (
    <Section title="Lines (editable until sent)">
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={l.id} className="grid grid-cols-6 gap-2 items-end">
            <div className="col-span-2 text-sm text-slate-900 pb-2">{l.item}</div>
            <Field label="Qty" error={save.fieldErrors[`lines.${i}.quantity`]}>
              <input type="number" min="0" step="any" value={l.quantity} onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} className={inputClass} />
            </Field>
            <Field label="Unit price ₹" error={save.fieldErrors[`lines.${i}.unit_price`]}>
              <input type="number" min="0" step="0.01" value={l.unit_price} onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)))} className={inputClass} />
            </Field>
            <div className="col-span-2 text-right text-sm tabular-nums pb-2">{inr(Number(l.quantity || 0) * Number(l.unit_price || 0))}</div>
          </div>
        ))}
        <div className="grid grid-cols-6 gap-2 items-end">
          <div className="col-span-3">
            <Field label="Expected delivery" error={save.fieldErrors.expected_delivery}>
              <input type="date" value={expected} onChange={e => setExpected(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div className="col-span-3 text-right text-sm pb-2">New total <b>{inr(total)}</b></div>
        </div>
        {save.error && !Object.keys(save.fieldErrors).length && <ErrorNote>{save.error}</ErrorNote>}
        {changed && (
          <div className="flex justify-end">
            <Button variant="primary" busy={save.busy} onClick={onSave}>Save changes</Button>
          </div>
        )}
      </div>
    </Section>
  );
}

/** The one action that fits the PO's current status. Extended in steps 4–5. */
function PoActions({ po, onDone }) {
  const [comment, setComment] = useState('');
  const approve = useMutation(() => procurementApi.approvePurchaseOrder(po.id, { comment: comment || null }));
  const reject = useMutation(() => procurementApi.rejectPurchaseOrder(po.id, { comment }));

  if (po.status === 'pending_approval') {
    return (
      <Section title="Manager approval">
        <Notice>This PO needs a manager's approval before it can be sent{Number(po.total_amount) > Number(po.request?.total_estimate || 0) ? ' (its total is above the approved amount)' : ''}.</Notice>
        <div className="mt-3 space-y-2">
          <Field label="Comment" hint="Required to reject. Rejecting moves on to the next supplier in the top 3.">
            <input value={comment} onChange={e => setComment(e.target.value)} className={inputClass} />
          </Field>
          {(approve.error || reject.error) && <ErrorNote>{approve.error || reject.error}</ErrorNote>}
          <div className="flex gap-2">
            <Button variant="success" busy={approve.busy} onClick={async () => (await approve.run()) && onDone()}>Approve PO</Button>
            <Button variant="danger" busy={reject.busy} disabled={comment.trim().length < 3} onClick={async () => (await reject.run()) && onDone()}>Reject</Button>
          </div>
        </div>
      </Section>
    );
  }
  return null;
}
