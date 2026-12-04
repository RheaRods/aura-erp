import React, { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';

const TITLES = {
  approve: 'Approve recommendation',
  edit: 'Edit suggested quantity',
  reject: 'Reject recommendation',
  ignore: 'Ignore recommendation',
};
const SUBMIT = { approve: 'Approve', edit: 'Save quantity', reject: 'Reject', ignore: 'Ignore' };

/** One small dialog for every decision. Mount it with a `key` so it starts fresh each time. */
export function DecisionModal({ mode, rec, busy, error, onClose, onSubmit }) {
  const original = rec?.original_payload_json || {};
  const [qty, setQty] = useState(rec?.recommend_qty != null ? String(rec.recommend_qty) : '');
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState(null);

  const needsQty = mode === 'approve' || mode === 'edit';

  const submit = (e) => {
    e.preventDefault();
    setLocalError(null);
    const payload = {};
    if (needsQty) {
      const n = Number(qty);
      if (!Number.isInteger(n) || n < 1) return setLocalError('Enter a whole number of 1 or more.');
      payload.quantity = n;
    }
    if (mode === 'reject') {
      if (!text.trim()) return setLocalError('Please give a reason for rejecting.');
      payload.reason = text.trim();
    } else if (text.trim()) {
      payload.note = text.trim();
    }
    onSubmit(payload);
  };

  return (
    <Modal isOpen={!!mode} onClose={onClose} title={TITLES[mode] || ''}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm font-semibold text-slate-900">{rec?.product_name}</p>

        {needsQty && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">Quantity</label>
            <input
              type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus
              placeholder="Units"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              {original.suggested_qty != null
                ? `The AI suggested ${original.suggested_qty}. Changing it keeps the AI figure on record.`
                : 'The AI did not suggest a quantity for this item, so please enter one.'}
            </p>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
            {mode === 'reject' ? 'Reason (required)' : 'Note (optional)'}
          </label>
          <textarea
            rows={3} value={text} onChange={(e) => setText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {(localError || error) && <p className="text-sm text-rose-600">{localError || error}</p>}

        <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="submit" disabled={busy}
            className={`px-5 py-2 rounded-xl text-sm font-medium text-white shadow-sm disabled:opacity-60 ${mode === 'reject' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {busy ? 'Saving…' : SUBMIT[mode]}
          </button>
        </div>
      </form>
    </Modal>
  );
}