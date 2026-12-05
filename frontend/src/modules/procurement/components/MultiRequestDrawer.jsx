import React, { useEffect, useMemo, useState } from 'react';
import { Check, Download, Pencil, Send } from 'lucide-react';
import { Drawer, Button, StatusBadge, Notice } from './ui';
import { Avatar, FilterPills } from './board';
import { num } from '../utils/format';

const SOURCES = [['', 'All'], ['forecast', 'Forecasting'], ['trend', 'Trend analyzer']];
const SOURCE_LABEL = { forecast: 'forecasting', trend: 'trend analyzer' };

/**
 * Pick several suggestions to order together. A first step only:
 *  - nothing here creates a request or touches the supplier flow
 *  - "Export as CSV" saves the picked items as a file
 *  - "Hand off to Procurement" (it will send a JSON file) stays off until that path is built
 */
export default function MultiRequestDrawer({ open, rows, onClose }) {
  const [picked, setPicked] = useState(() => new Set());
  const [source, setSource] = useState('');
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState({});   // key -> edited quantity text; absent = the suggested one

  useEffect(() => {
    if (open) {
      setPicked(new Set());
      setSource('');
      setEditing(false);
      setQty({});
    }
  }, [open]);

  const shown = useMemo(() => (source ? rows.filter(r => r.source === source) : rows), [rows, source]);
  const chosen = useMemo(() => rows.filter(r => picked.has(r.key)), [rows, picked]);
  const allShown = shown.length > 0 && shown.every(r => picked.has(r.key));
  const qtyOf = r => (qty[r.key] !== undefined ? qty[r.key] : String(r.quantity ?? ''));
  const valid = r => /^\d+$/.test(qtyOf(r)) && Number(qtyOf(r)) >= 1 && Number(qtyOf(r)) <= 1000000;
  const units = chosen.reduce((s, r) => s + (valid(r) ? Number(qtyOf(r)) : 0), 0);
  const bad = chosen.filter(r => !valid(r)).length;

  const toggle = key =>
    setPicked(p => {
      const n = new Set(p);
      n.has(key) ? n.delete(key) : n.add(key);
      return n;
    });
  const toggleAll = () =>
    setPicked(p => {
      const n = new Set(p);
      shown.forEach(r => (allShown ? n.delete(r.key) : n.add(r.key)));
      return n;
    });

  const exportCsv = () => {
    const cols = [
      ['source', r => SOURCE_LABEL[r.source] || r.source],
      ['request_type', r => r.request_type],
      ['product_id', r => r.product_id],
      ['product_name', r => r.product_name],
      ['category', r => r.category],
      ['unit', r => r.unit_of_measure],
      ['quantity', r => Number(qtyOf(r))],
      ['suggested_quantity', r => r.quantity],
      ['priority', r => r.priority],
      ['reason', r => r.reason],
    ];
    // A spreadsheet runs a cell that starts with = + - @ as a formula, so defuse those.
    const cell = v => {
      let t = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = [cols.map(c => c[0]).join(','), ...chosen.map(r => cols.map(c => cell(c[1](r))).join(','))];
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `suggestions_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title="Request several products together"
      subtitle="Tick the suggestions you want to order together. No supplier is picked here."
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-600">
            <b className="text-ink-900">{chosen.length}</b> selected{chosen.length > 0 && <> · {num(units)} units in all</>}
            {bad > 0 && <span className="ml-2 font-semibold text-rose-600">Fix {bad} quantity</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEditing(e => !e)} disabled={chosen.length === 0}>
              {editing ? <><Check className="w-4 h-4" /> Done</> : <><Pencil className="w-4 h-4" /> Edit quantity</>}
            </Button>
            <Button onClick={exportCsv} disabled={chosen.length === 0 || bad > 0}><Download className="w-4 h-4" /> Export as CSV</Button>
            <Button variant="primary" disabled title="Not available yet: this hand-off is still to be built"><Send className="w-4 h-4" /> Hand off to Procurement</Button>
          </div>
        </div>
      }
    >
      <Notice tone="amber">Hand off to Procurement is switched off for now. You can pick products, change their quantities and export them as a CSV file.</Notice>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <FilterPills label="Filter by source" value={source} onChange={setSource} options={SOURCES.map(([value, label]) => ({ value, label }))} />
        <button type="button" onClick={toggleAll} disabled={shown.length === 0} className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-iris-700 hover:bg-iris-50 disabled:opacity-50">
          {allShown ? 'Clear these' : 'Select all'}
        </button>
      </div>

      <ul className="mt-3 space-y-2">
        {shown.length === 0 && <li className="rounded-3xl bg-white p-6 text-center text-sm text-ink-500">No suggestions here.</li>}
        {shown.map(r => {
          const on = picked.has(r.key);
          return (
            <li key={r.key} className={`flex items-center gap-2 rounded-3xl pr-3.5 transition-colors ${on ? 'bg-iris-100 ring-2 ring-iris-500' : 'bg-white hover:bg-iris-50'}`}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(r.key)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-3xl p-3.5 text-left"
              >
                <span className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-lg border-2 ${on ? 'border-iris-600 bg-iris-600 text-white' : 'border-ink-300 bg-white'}`}>
                  {on && <Check className="h-4 w-4" strokeWidth={3} />}
                </span>
                <Avatar name={r.product_name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-ink-900">{r.product_name || '-'}</span>
                  <span className="block text-sm text-ink-500">
                    {on && qtyOf(r) !== String(r.quantity) && valid(r)
                      ? <>Order: <b className="text-iris-700">{num(qtyOf(r))}</b> {r.unit_of_measure || ''} (suggested {num(r.quantity)})</>
                      : <>Suggested: {num(r.quantity)} {r.unit_of_measure || ''}</>}
                  </span>
                </span>
              </button>
              {on && editing ? (
                <label className="flex flex-shrink-0 items-center gap-2">
                  <span className="sr-only">Quantity for {r.product_name}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={qtyOf(r)}
                    onChange={e => setQty(q => ({ ...q, [r.key]: e.target.value.replace(/\D/g, '').slice(0, 7) }))}
                    aria-invalid={!valid(r)}
                    className={`w-24 rounded-2xl border bg-white px-3 py-2 text-right text-sm font-semibold tabular-nums text-ink-900 focus:outline-none focus:ring-4 ${valid(r) ? 'border-iris-300 focus:border-iris-500 focus:ring-iris-100' : 'border-rose-400 focus:ring-rose-100'}`}
                  />
                </label>
              ) : (
                <span className="flex flex-shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={r.priority} />
                  <span className="text-xs text-ink-500">{SOURCE_LABEL[r.source] || ''}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Drawer>
  );
}
