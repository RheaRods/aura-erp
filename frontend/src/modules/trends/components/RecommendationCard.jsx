import React, { useState } from 'react';
import { Check, Pencil, EyeOff, X, ChevronDown } from 'lucide-react';
import { ScoreRing, DirectionChip, PriorityChip, StatusChip, EvidenceList, formatUtc } from './TrendUi';

const ACTION_LABELS = { approve: 'Approved', reject: 'Rejected', ignore: 'Ignored', edit: 'Edited' };

function Stat({ label, value }) {
  return (
    <div className="bg-slate-50 rounded-xl px-3 py-2.5 text-center">
      <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">{label}</p>
      <p className="text-base font-bold text-slate-900 mt-0.5">{value ?? '—'}</p>
    </div>
  );
}

/** One reorder suggestion for a product already in Item Master. */
export function RecommendationCard({ rec, evidence, onAction }) {
  const [open, setOpen] = useState(false);
  const o = rec.original_payload_json || {};
  const history = rec.payload_json?.history || [];
  const keywords = rec.payload_json?.keywords || o.keywords || [];
  const pending = rec.status === 'pending';
  const last = history[history.length - 1];
  const noSuggestion = o.suggested_qty == null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-block mb-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200">Inventory trending</span>
          <h3 className="font-bold text-slate-900 text-base leading-snug">{rec.product_name}</h3>
          <p className="text-xs text-slate-500 mt-0.5">Trend: {keywords.join(', ') || '—'}</p>
        </div>
        {pending ? <PriorityChip priority={rec.priority} /> : <StatusChip status={rec.status} />}
      </div>

      <div className="flex items-center gap-3">
        <ScoreRing score={o.trend_score} />
        <div className="space-y-1">
          <DirectionChip direction={o.trend_direction} />
          <p className="text-xs text-slate-500 capitalize">{o.trend_confidence || 'low'} confidence</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="In stock" value={o.stock_now} />
        <Stat label="Days left" value={o.days_of_cover != null ? Math.round(o.days_of_cover) : null} />
        <Stat label="AI suggests" value={o.suggested_qty} />
      </div>

      {noSuggestion && pending && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          Not enough data for a quantity. Enter one to approve.
        </p>
      )}
      {rec.edited && (
        <p className="text-xs text-slate-600">
          Quantity set by a person: <span className="font-semibold text-slate-900">{rec.recommend_qty}</span>
        </p>
      )}

      {!pending && last && (
        <div className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5 space-y-0.5">
          <p>
            <span className="font-semibold text-slate-800">{ACTION_LABELS[last.action] || last.action}</span> by {last.by} · {formatUtc(last.at)}
            {rec.status === 'approved' && <> · quantity <span className="font-semibold">{rec.recommend_qty}</span></>}
          </p>
          {rec.rejection_reason && <p>Reason: {rec.rejection_reason}</p>}
          {last.note && <p>Note: {last.note}</p>}
        </div>
      )}

      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline self-start">
        {open ? 'Hide details' : 'Why this recommendation'} <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-3">
          <p className="text-xs text-slate-600 leading-relaxed">{o.note || rec.reason}</p>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Evidence</p>
            <EvidenceList items={evidence} />
          </div>
          {history.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Decision history</p>
              <ul className="space-y-1">
                {history.map((h, i) => (
                  <li key={i} className="text-xs text-slate-600">
                    {formatUtc(h.at)} · {ACTION_LABELS[h.action] || h.action} by {h.by}
                    {h.quantity_before !== h.quantity_after && <> · quantity {h.quantity_before ?? '—'} → {h.quantity_after}</>}
                    {h.note ? <> · “{h.note}”</> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {pending && (
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button onClick={() => onAction('approve', rec)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-sm">
            <Check className="w-4 h-4" /> Approve
          </button>
          <button onClick={() => onAction('edit', rec)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50">
            <Pencil className="w-4 h-4" /> Edit qty
          </button>
          <button onClick={() => onAction('ignore', rec)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50">
            <EyeOff className="w-4 h-4" /> Ignore
          </button>
          <button onClick={() => onAction('reject', rec)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-rose-200 text-rose-600 hover:bg-rose-50">
            <X className="w-4 h-4" /> Reject
          </button>
        </div>
      )}
    </div>
  );
}