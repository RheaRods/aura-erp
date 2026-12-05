import React, { useState } from 'react';
import { Check, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/modules/procurement/components/ui';

/*
 * One product, small: how long it lasts, how much to order, and why.
 *
 * Three answers a person can give, saved as they go:
 *   Approve         "yes, order this much". Records the decision only: it
 *                   creates no order and reaches no one.
 *   Edit quantity   change the amount first; approve afterwards, or not.
 *   Remove          not wanted. The card leaves the list, and can be brought back.
 *
 * Two kinds of card. "level": the product is touching its reorder level.
 * "forecast": the forecast says to order, or that demand is rising. The forecast
 * never changes a reorder level and no level number is shown here.
 */
const PRIORITY = {
  high: ['Order soon', 'bg-rose-50 text-rose-700 border-rose-200'],
  medium: ['Watch', 'bg-amber-50 text-amber-700 border-amber-200'],
  low: ['In demand, plenty in stock', 'bg-iris-50 text-iris-700 border-iris-200'],
};
const KIND = { level: 'Touching reorder level', forecast: 'Forecast' };

function Tile({ label, value, hint, strong }) {
  return (
    <div className="bg-ink-50 rounded-[16px] px-3 py-2.5 text-center">
      <p className="text-[11px] font-semibold text-ink-500 uppercase tracking-wide">{label}</p>
      <p className={`text-base font-bold mt-0.5 tabular-nums ${strong ? 'text-iris-700' : 'text-ink-900'}`}>{value}</p>
      {hint && <p className="text-[11px] text-ink-500 mt-0.5">{hint}</p>}
    </div>
  );
}

export function ReorderCard({ item, decision, onDecide }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(null);

  const status = decision?.status || 'none';
  const qty = decision?.quantity ?? item.order_now;
  const wantsOrder = qty > 0;
  const noun = item.kind === 'level' ? 'Ignore' : 'Remove';
  const edited = decision && decision.quantity !== item.order_now;

  const decide = async (patch, key) => {
    setBusy(key);
    try { await onDecide(item, patch); } finally { setBusy(null); }
  };
  const startEdit = () => { setDraft(String(qty)); setEditing(true); };
  const saveEdit = async () => {
    const n = Math.max(0, Math.round(Number(draft)));
    if (!Number.isFinite(n)) return;
    await decide({ status: status === 'approved' ? 'approved' : 'pending', quantity: n }, 'edit');
    setEditing(false);
  };

  return (
    <article className={`rise bg-white rounded-[26px] p-5 flex flex-col gap-3.5 ${status === 'removed' ? 'opacity-70' : ''}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-ink-900 text-base leading-snug">{item.product_name}</h3>
          <p className="text-xs text-ink-500 mt-0.5">{item.category} · {KIND[item.kind]}</p>
        </div>
        {status === 'approved' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200 whitespace-nowrap">
            <Check className="w-3.5 h-3.5" /> Approved
          </span>
        ) : status === 'removed' ? (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-ink-100 text-ink-600 border-ink-200 whitespace-nowrap">{item.kind === 'level' ? 'Ignored' : 'Removed'}</span>
        ) : (
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${PRIORITY[item.priority][1]}`}>
            {PRIORITY[item.priority][0]}
          </span>
        )}
      </header>

      <div className="grid grid-cols-2 gap-2">
        <Tile label="Available" value={item.stock} hint={item.stock > 0 ? undefined : 'out of stock'} />
        <Tile
          label="Suggested"
          value={wantsOrder ? `${qty} u` : 'No order'}
          hint={edited ? `suggested ${item.order_now}` : undefined}
          strong={wantsOrder && status !== 'removed'}
        />
      </div>

      <p className="text-xs text-ink-600 leading-relaxed">{item.reason}</p>

      {editing && (
        <div className="flex flex-wrap items-center gap-2 bg-iris-50 rounded-[16px] px-3 py-2.5">
          <label className="text-xs text-ink-700 flex items-center gap-2">
            Order
            <input
              type="number" min="0" autoFocus value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(false); }}
              className="w-20 rounded-full border border-ink-200 px-3 py-1 text-center font-semibold text-ink-900 tabular-nums"
              aria-label="Quantity to order"
            />
            units
          </label>
          <Button variant="primary" busy={busy === 'edit'} className="!py-1 !text-xs" onClick={saveEdit}>Save</Button>
          <Button variant="secondary" className="!py-1 !text-xs" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      )}

      {!editing && status !== 'removed' && (
        <div className="flex flex-wrap gap-2">
          {status === 'approved' ? (
            <Button variant="secondary" busy={busy === 'undo'} className="!py-1.5 !text-xs"
                    onClick={() => decide({ status: 'pending', quantity: qty }, 'undo')}>
              <RotateCcw className="w-3.5 h-3.5" /> Undo approval
            </Button>
          ) : (
            <Button variant="primary" busy={busy === 'approve'} disabled={!wantsOrder} className="!py-1.5 !text-xs"
                    onClick={() => decide({ status: 'approved', quantity: qty }, 'approve')}>
              <Check className="w-3.5 h-3.5" /> Approve
            </Button>
          )}
          <Button variant="secondary" className="!py-1.5 !text-xs" onClick={startEdit}>
            <Pencil className="w-3.5 h-3.5" /> Edit quantity
          </Button>
          <Button variant="danger" busy={busy === 'remove'} className="!py-1.5 !text-xs"
                  onClick={() => decide({ status: 'removed', quantity: qty }, 'remove')}>
            <Trash2 className="w-3.5 h-3.5" /> {noun}
          </Button>
        </div>
      )}

      {status === 'removed' && (
        <Button variant="secondary" busy={busy === 'back'} className="!py-1.5 !text-xs self-start"
                onClick={() => decide({ status: 'pending', quantity: qty }, 'back')}>
          <RotateCcw className="w-3.5 h-3.5" /> Bring back
        </Button>
      )}

      {status === 'approved' && (
        <p className="text-[11px] text-ink-500">Approved for {qty} units. Nothing is ordered yet.</p>
      )}

    </article>
  );
}

export default ReorderCard;
