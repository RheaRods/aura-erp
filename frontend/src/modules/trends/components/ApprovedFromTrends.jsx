import React, { useCallback, useEffect, useState } from 'react';
import { PackagePlus, Trash2, Download, Send, FileText } from 'lucide-react';
import { useCurrentUser } from '../../../lib/auth/CurrentUserContext';
import { trendsApi } from '../trendsApi';

const CSV_HEADER = ['draft_id', 'item_type', 'product_id', 'product_name', 'quantity', 'ai_suggested_quantity', 'trend_score', 'confidence', 'trend', 'note'];
const keyOf = (i) => `${i.source}:${i.source_id}`;

function TypeTag({ type }) {
  return type === 'new_product'
    ? <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-blue-50 text-blue-700 border-blue-200">New product</span>
    : <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200">Inventory trending</span>;
}

function csvPreview(draft) {
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = draft.items.map((i) => [draft.draft_id, i.item_type, i.product_id, i.product_name, i.quantity, i.ai_suggested_quantity, i.trend_score, i.confidence, i.trend, i.note]);
  return [CSV_HEADER, ...rows].map((r) => r.map(q).join(',')).join('\n');
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

/**
 * Procurement > Requests: items approved in the Trend Analyzer are gathered into ONE draft order,
 * reviewed here, and handed to Procurement as JSON (CSV is only for reading).
 * No supplier, price or PO number is added here: Procurement does that after the hand-off.
 */
const STORE = 'aura_demo_trend_draft_v1';

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(STORE)) || { items: [], exported: null }; } catch { return { items: [], exported: null }; }
}
function saveLocal(v) { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* demo only */ } }

/** Same shape the real backend will produce at integration time. */
function buildDocument(items, by, status, exportedAt) {
  return {
    schema: 'aura.trend_draft_order.v1',
    draft_id: 'DEMO',
    status,
    created_by: by,
    created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    exported_at: exportedAt,
    items,
    item_count: items.length,
    total_quantity: items.reduce((s, i) => s + i.quantity, 0),
    notes: 'Draft only. No supplier, price or purchase order number is included: Procurement finds vendors and creates the PO. Quantities were approved by a person; ai_suggested_quantity is the figure the agent first proposed. New products are not in Item Master and have no product_id.',
  };
}

/**
 * DEMO of the hand-off: Procurement > Requests shows what the Trend Analyzer approved.
 * Approved items are READ from the backend. The draft order is kept in THIS BROWSER only:
 * nothing is saved to the database. At integration the same screen will use the backend draft endpoints.
 * No supplier, price or PO number is added here: Procurement does that after the hand-off.
 */
export default function ApprovedFromTrends() {
  const { profile } = useCurrentUser();
  const by = profile?.full_name || 'Prototype user';
  const [approved, setApproved] = useState(null);
  const [error, setError] = useState(null);
  const [local, setLocal] = useState(loadLocal);
  const [msg, setMsg] = useState(null);
  const [picked, setPicked] = useState({});
  const [format, setFormat] = useState('json');

  const load = useCallback(async () => {
    try { setApproved((await trendsApi.handoff()).available || []); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const update = (next) => { setLocal(next); saveLocal(next); };

  const inDraft = new Set(local.items.map(keyOf));
  const exportedKeys = new Set((local.exported?.items || []).map(keyOf));
  const available = (approved || []).filter((i) => !inDraft.has(keyOf(i)) && !exportedKeys.has(keyOf(i)));
  const chosen = available.filter((i) => picked[keyOf(i)]);
  const draft = local.items.length ? buildDocument(local.items, by, 'draft', null) : null;

  const addChosen = () => {
    update({ ...local, items: [...local.items, ...chosen] });
    setPicked({});
    setMsg({ ok: true, text: `${chosen.length} item(s) added to the draft order.` });
  };
  const setQty = (i, n) => update({ ...local, items: local.items.map((x) => (keyOf(x) === keyOf(i) ? { ...x, quantity: n } : x)) });
  const remove = (i) => update({ ...local, items: local.items.filter((x) => keyOf(x) !== keyOf(i)) });
  const discard = () => { if (window.confirm('Discard this draft? Its items go back to the approved list.')) { update({ ...local, items: [] }); setMsg(null); } };

  const doExport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const doc = buildDocument(local.items, by, 'exported', new Date().toISOString().slice(0, 19).replace('T', ' '));
      download(`draft_order_${stamp}.json`, JSON.stringify(doc, null, 2), 'application/json');
      update({ items: [], exported: doc });
      setMsg({ ok: true, text: 'Exported as JSON. This is the file Procurement receives at hand-off. The draft is now closed.' });
    } else {
      download(`draft_order_${stamp}.csv`, csvPreview(draft), 'text/csv');
      setMsg({ ok: true, text: 'CSV downloaded for reading. The draft is still open.' });
    }
  };

  if (error) return <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 text-sm">{error}</div>;
  if (!approved) return <p className="text-sm text-slate-500">Loading…</p>;

  return (
    <div className="space-y-6">
      <div className="rounded-xl px-4 py-3 text-xs border bg-amber-50 border-amber-200 text-amber-800">
        Demo of the hand-off. Approved items come from the Trend Analyzer. The draft order is kept in this browser only and nothing is saved to the database.
      </div>
      {msg && <div className={`rounded-xl px-4 py-3 text-sm border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>{msg.text}</div>}

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between gap-3 mb-1">
          <h3 className="font-bold text-slate-900">Approved in Trend Analyzer</h3>
          <button onClick={addChosen} disabled={!chosen.length}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2">
            <PackagePlus className="w-4 h-4" /> Add {chosen.length || ''} to draft order
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-3">New products are not added to your inventory. They only travel in the draft order; stock is added later when goods arrive and the invoice is scanned.</p>
        {available.length === 0 ? <p className="text-sm text-slate-500">Nothing waiting. Approve items in the Trend Analyzer first.</p> : (
          <ul className="divide-y divide-slate-100">
            {available.map((i) => (
              <li key={keyOf(i)} className="py-3 flex items-center gap-3">
                <input type="checkbox" checked={!!picked[keyOf(i)]} onChange={(e) => setPicked({ ...picked, [keyOf(i)]: e.target.checked })} className="w-4 h-4" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{i.product_name}</p>
                  <p className="text-xs text-slate-500">{i.note}</p>
                </div>
                <TypeTag type={i.item_type} />
                <div className="text-right w-28">
                  <p className="text-sm font-bold text-slate-900">{i.quantity} units</p>
                  {i.ai_suggested_quantity != null && i.ai_suggested_quantity !== i.quantity && <p className="text-[11px] text-slate-500">AI suggested {i.ai_suggested_quantity}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2"><FileText className="w-4 h-4 text-blue-600" /> Draft order</h3>
          {draft && <button onClick={discard} className="text-xs font-semibold text-rose-600 hover:underline">Discard draft</button>}
        </div>

        {!draft ? <p className="text-sm text-slate-500">No open draft. Tick approved items above and add them.</p> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="text-xs font-semibold text-slate-500 uppercase border-b border-slate-200">
                  <tr><th className="py-2 pr-3">Product</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Quantity</th><th className="py-2 pr-3">AI suggested</th><th /></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.items.map((i) => (
                    <tr key={keyOf(i)}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{i.product_name}</td>
                      <td className="py-2.5 pr-3"><TypeTag type={i.item_type} /></td>
                      <td className="py-2.5 pr-3">
                        <input type="number" min="1" defaultValue={i.quantity} key={`${keyOf(i)}-${i.quantity}`}
                          onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n !== i.quantity) setQty(i, n); }}
                          className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">{i.ai_suggested_quantity ?? '—'}</td>
                      <td className="py-2.5 text-right">
                        <button onClick={() => remove(i)} className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50" title="Remove"><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500 mt-2">{draft.item_count} item(s), {draft.total_quantity} units in total. No supplier or price yet: Procurement adds those.</p>

            <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex bg-slate-200 p-1 rounded-lg">
                {['json', 'csv'].map((f) => (
                  <button key={f} onClick={() => setFormat(f)} className={`px-4 py-1.5 rounded-md text-xs font-semibold ${format === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>{f.toUpperCase()}</button>
                ))}
              </div>
              <button onClick={doExport} className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2">
                {format === 'json' ? <><Send className="w-4 h-4" /> Export JSON and hand off</> : <><Download className="w-4 h-4" /> Export CSV (for reading)</>}
              </button>
            </div>
            <pre className="mt-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 overflow-auto max-h-64">{format === 'json' ? JSON.stringify(draft, null, 2) : csvPreview(draft)}</pre>
            <p className="text-xs text-slate-500 mt-2">{format === 'json' ? 'JSON is the hand-off file for Procurement. Exporting it closes this draft.' : 'CSV is only for people to read. Exporting it does not close the draft.'}</p>
          </>
        )}

        {local.exported && (
          <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-100">
            Last hand-off: {local.exported.item_count} item(s), {local.exported.total_quantity} units, exported {local.exported.exported_at} (UTC).
          </p>
        )}
      </section>
    </div>
  );
}
