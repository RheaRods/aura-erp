import React, { useState } from 'react';
import { Sparkles, ChevronDown, Check, Pencil, EyeOff, X } from 'lucide-react';
import { ScoreRing, DirectionChip, StatusChip, EvidenceList, formatUtc } from './TrendUi';

const ACTION_LABELS = { approve: 'Approved', reject: 'Rejected', ignore: 'Ignored', edit: 'Edited' };

/** A trend for a product that is NOT in Item Master. No ID, SKU, price or supplier is shown or invented. */
export function IdeaCard({ insight, opportunity, onAction }) {
  const [open, setOpen] = useState(false);
  const s = insight.source_summary || {};
  const name = insight.product_name ? insight.product_name.charAt(0).toUpperCase() + insight.product_name.slice(1) : 'Unnamed idea';
  const status = opportunity?.decision_status || 'pending';
  const pending = status === 'pending';
  const history = opportunity?.decision_history || [];
  const last = history[history.length - 1];
  const qty = opportunity?.recommendation_qty;
  const originalQty = history.length ? history[0].quantity_before : qty;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1 mb-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-blue-50 text-blue-700 border-blue-200">
            <Sparkles className="w-3 h-3" /> New product
          </span>
          <h3 className="font-bold text-slate-900 text-base leading-snug">{name}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{insight.region || 'Goa'} · not in your Item Master</p>
        </div>
        {!pending && <StatusChip status={status} />}
      </div>

      <div className="flex items-center gap-3">
        <ScoreRing score={insight.trend_score} />
        <div className="space-y-1">
          <DirectionChip direction={s.direction} />
          <p className="text-xs text-slate-500 capitalize">{s.confidence || 'low'} confidence</p>
        </div>
      </div>

      {qty != null && (
        <div className="bg-slate-50 rounded-xl px-3 py-2.5">
          <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Suggested test quantity</p>
          <p className="text-base font-bold text-slate-900 mt-0.5">
            {qty} units
            {originalQty != null && originalQty !== qty && <span className="text-xs font-normal text-slate-500"> (AI suggested {originalQty})</span>}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">A small trial amount, not measured demand. Edit it if needed.</p>
        </div>
      )}

      {!pending && last && (
        <div className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5 space-y-0.5">
          <p><span className="font-semibold text-slate-800">{ACTION_LABELS[last.action] || last.action}</span> by {last.by} · {formatUtc(last.at)}</p>
          {opportunity?.decision_note && <p>Note: {opportunity.decision_note}</p>}
          {status === 'approved' && <p>Approving records your decision only. Nothing is ordered or added to Item Master.</p>}
        </div>
      )}

      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline self-start">
        {open ? 'Hide evidence' : 'Show evidence'} <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <EvidenceList items={s.evidence} />}

      {pending && opportunity && (
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button onClick={() => onAction('approve', opportunity, name)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-sm">
            <Check className="w-4 h-4" /> Approve
          </button>
          <button onClick={() => onAction('edit', opportunity, name)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50">
            <Pencil className="w-4 h-4" /> Edit qty
          </button>
          <button onClick={() => onAction('ignore', opportunity, name)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50">
            <EyeOff className="w-4 h-4" /> Ignore
          </button>
          <button onClick={() => onAction('reject', opportunity, name)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-rose-200 text-rose-600 hover:bg-rose-50">
            <X className="w-4 h-4" /> Reject
          </button>
        </div>
      )}
    </div>
  );
}
