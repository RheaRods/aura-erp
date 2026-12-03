import React from 'react';
import { inr, num } from '../utils/format';

const FLAG_TONES = { red: 'bg-rose-600', amber: 'bg-yellow-400', green: 'bg-emerald-500' };

/** Red / amber / green flag chips. `reasons` shows the rule's explanation inline. */
export function FlagChips({ flags = [], reasons = false }) {
  if (!flags.length) return null;
  return (
    <span className={reasons ? 'flex flex-col gap-1' : 'inline-flex flex-wrap gap-1'}>
      {flags.map(f => (
        <span key={f.code} className={reasons ? 'text-xs' : ''} title={f.reason}>
          <span className="lbl inline-flex items-center gap-1.5 border border-slate-900 bg-white text-[11px] leading-4 px-1.5 py-px"><span className={`w-2 h-2 ${FLAG_TONES[f.level]}`} aria-hidden="true" />{f.label}</span>
          {reasons && <span className="text-slate-600 ml-1.5">{f.reason}</span>}
        </span>
      ))}
    </span>
  );
}

export function ScoreBox({ value }) {
  const none = value === null || value === undefined;
  const tone = none ? 'bg-white text-slate-600' : value >= 70 ? 'bg-slate-900 text-white' : 'bg-rose-600 text-white';
  return (
    <span title={none ? 'No data to score' : `Score ${Number(value).toFixed(1)} out of 100`} className={`disp grid place-items-center w-14 h-14 flex-shrink-0 border border-slate-900 text-3xl ${tone}`}>
      {none ? '–' : Number(value).toFixed(0)}
    </span>
  );
}

export function ConfidenceBar({ value }) {
  const pct = Math.round((value || 0) * 100);
  const color = value >= 0.7 ? 'bg-slate-900' : value >= 0.5 ? 'bg-yellow-400' : 'bg-rose-600';
  return (
    <span className="inline-flex items-center gap-1.5" title={`Confidence ${pct}% (computed in code)`}>
      <span className="w-12 h-1.5 bg-slate-200 overflow-hidden"><span className={`block h-full ${color}`} style={{ width: `${pct}%` }} /></span>
      <span className="text-xs tabular-nums text-slate-600">{pct}% sure</span>
    </span>
  );
}

const SUB_LABELS = {
  price: 'Price', on_time: 'On time', quality: 'Quality', lead_time: 'Lead time',
  rating: 'Rating', distance: 'Distance', match: 'Catalogue match',
};

/** The "why" behind one candidate's score: every input, sub-score, weight and flag. */
export default function CandidateEvidence({ candidate }) {
  const e = candidate.evidence || {};
  const i = e.inputs || {};
  const subs = e.sub_scores || {};
  const weights = e.weights_used || {};
  const totalW = Object.values(weights).reduce((s, w) => s + w, 0) || 1;
  const cp = e.confidence_parts || {};

  return (
    <div className="grid md:grid-cols-2 gap-4 text-xs">
      <div>
        <div className="font-bold mb-2">
          Score {candidate.composite ?? '—'} / 100: weighted average of the parts with data
        </div>
        <ul className="space-y-1.5">
          {Object.keys(SUB_LABELS).filter(k => k in subs).map(k => {
            const v = subs[k];
            const w = weights[k];
            return (
              <li key={k} className="flex items-center gap-2">
                <span className="w-28 text-slate-600">{SUB_LABELS[k]}</span>
                <span className="flex-1 h-1.5 bg-slate-200 overflow-hidden">
                  {v !== null && <span className="block h-full bg-blue-600" style={{ width: `${Math.round(v * 100)}%` }} />}
                </span>
                <span className="w-10 text-right tabular-nums">{v === null ? 'n/a' : Math.round(v * 100)}</span>
                <span className="w-14 text-right text-slate-600">{w ? `×${Math.round((w / totalW) * 100)}%` : 'not used'}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 font-bold">Confidence {Math.round((candidate.confidence || 0) * 100)}% (code, not AI)</div>
        <div className="text-slate-600 mt-1">
          history depth {Math.round((cp.depth || 0) * 100)}% · consistency {Math.round((cp.consistency || 0) * 100)}% ·
          data coverage {Math.round((cp.coverage || 0) * 100)}% · lead over next {Math.round((cp.gap || 0) * 100)}%
        </div>
      </div>
      <div>
        <div className="font-bold mb-2">Facts used</div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600">
          <dt>Price</dt><dd>{i.quoted_price != null ? `${inr(i.quoted_price)} (${i.price_source === 'vendor_quote' ? 'quote for this request' : 'catalogue'})` : 'no quote'}{i.cheapest_price != null && i.quoted_price != null ? ` · cheapest ${inr(i.cheapest_price)}` : ''}</dd>
          <dt>History used</dt><dd>{e.history_scope === 'product' ? 'this product only' : e.history_scope === 'overall' ? `all products${e.request_type === 'reorder' ? ` (only ${i.product_orders} for this product)` : ''}` : 'none'}</dd>
          <dt>Past orders</dt><dd>{i.orders}{i.on_time_pct != null ? ` · ${i.on_time_pct}% on time` : ''}</dd>
          <dt>Quality issues</dt><dd>{i.quality_issues} in history · {i.receipt_issues}/{i.receipts} receipts{i.wrong_brand_count ? ` · ${i.wrong_brand_count} wrong brand` : ''}</dd>
          <dt>Avg rating</dt><dd>{i.avg_rating != null ? `${i.avg_rating} / 5` : '—'}</dd>
          <dt>Lead time</dt><dd>{i.lead_days != null ? `${num(i.lead_days)} days (${i.lead_time_source === 'history' ? 'from history' : 'estimated from distance'})` : '—'}</dd>
          <dt>Avg delay</dt><dd>{i.avg_delay_days != null ? `${i.avg_delay_days} days` : '—'}</dd>
          <dt>Distance</dt><dd>{i.distance_km != null ? `${i.distance_km} km from the store` : 'no location'}</dd>
          {i.trend_earlier_pct != null && (<><dt>Trend</dt><dd>{i.trend_earlier_pct}% → {i.trend_later_pct}% good deliveries</dd></>)}
          {e.request_type === 'new_item' && (<><dt>Catalogue match</dt><dd>{i.product_match || '—'}</dd></>)}
        </dl>
        <div className="font-bold mt-3 mb-1">Flags</div>
        <FlagChips flags={candidate.flags} reasons />
      </div>
    </div>
  );
}
