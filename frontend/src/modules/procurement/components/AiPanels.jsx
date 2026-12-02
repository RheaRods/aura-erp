import React from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Notice, StatusBadge } from './ui';
import { dateTime } from '../utils/format';

const TONES = { green: 'green', amber: 'amber', red: 'red' };
const PATTERNS = {
  improving: 'Improving', declining: 'Declining', seasonal_delays: 'Seasonal delays', brand_substitution: 'Sends another brand',
  damage: 'Damage', consistent: 'Consistent', other: 'Pattern',
};

/** Who wrote it. Demo answers are always labelled, so nobody takes them for real advice. */
export function AiSource({ model, fake, at }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
      {fake ? <StatusBadge tone="amber" label="Demo AI: canned answers" /> : model}
      {at && <span>· {dateTime(at)}</span>}
    </span>
  );
}

export function AiFlag({ analysis }) {
  return analysis ? <StatusBadge tone={TONES[analysis.flag]} label={`AI: ${analysis.flag}`} /> : null;
}

/** The analyst's view of one supplier. Scores and confidence are not touched by it. */
export function AiAnalysis({ analysis }) {
  if (!analysis) return null;
  return (
    <div className="text-xs text-slate-700 border border-violet-200 bg-white rounded-lg p-3 mb-3">
      <div className="flex items-center gap-2 font-semibold mb-1.5"><Sparkles className="w-3.5 h-3.5 text-violet-600" /> AI analysis <AiFlag analysis={analysis} /></div>
      <ul className="list-disc pl-4 space-y-0.5">{analysis.reasons.map(r => <li key={r}>{r}</li>)}</ul>
      {analysis.patterns.map(p => <p key={p.note} className="mt-1.5"><b>{PATTERNS[p.type] || 'Pattern'}:</b> {p.note}</p>)}
      {analysis.data_gaps.length > 0 && <p className="mt-1.5 text-slate-500"><b>Missing data:</b> {analysis.data_gaps.join(' ')}</p>}
    </div>
  );
}

/** The AI's top 3 with its reasons, or why there is none. It only fills in the form below. */
export function AiRecommendation({ ai, names, busy, error, onRun, onUse }) {
  const rerun = (
    <Button busy={busy} onClick={onRun}>
      {!busy && <Sparkles className="w-4 h-4" />} {ai ? 'Re-run AI' : 'Run AI analysis'}
    </Button>
  );
  return (
    <section className="border border-violet-200 rounded-lg" aria-label="AI recommendation">
      <div className="px-3 py-2 bg-violet-50 border-b border-violet-200 rounded-t-lg flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
          <Sparkles className="w-4 h-4 text-violet-600" /> AI recommendation
          {ai && <AiSource model={ai.model} fake={ai.fake} at={ai.generated_at} />}
        </span>
        <span className="flex gap-2">
          {rerun}
          {ai && <Button variant="primary" disabled={ai.stale || busy} onClick={onUse}>Use AI top 3</Button>}
        </span>
      </div>
      <div className="p-3 space-y-3 text-sm" aria-live="polite">
        {busy && <p className="text-slate-500">The AI is reading the suppliers' records. This can take up to a minute; you can already pick by hand below.</p>}
        {error && !busy && <Notice>{error} Pick the top 3 by hand below{ai ? '; the earlier AI analysis is still shown' : ''}.</Notice>}
        {ai?.stale && !busy && <Notice>Scores, prices or suppliers changed after this analysis. Re-run AI to use it.</Notice>}
        {ai && (
          <>
            <ol className={`space-y-2 ${ai.stale ? 'opacity-60' : ''}`}>
              {ai.picks.map(p => (
                <li key={p.supplier_id} className="flex gap-2">
                  <span className="text-xs font-bold text-slate-400 w-6 pt-0.5">#{p.rank}</span>
                  <span>
                    <b className="text-slate-900">{names[p.supplier_id] || `Supplier ${p.supplier_id}`}</b> <span className="text-slate-600">{p.rationale}</span>
                    {p.caution && <span className="block text-amber-800">Caution: {p.caution}</span>}
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-slate-500">
              {ai.difference_reason ? <><b className="text-amber-800">Differs from the score order:</b> {ai.difference_reason}</> : 'Same order as the calculated scores.'}
            </p>
            {ai.left_out.length > 0 && (
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer">Why the others were left out</summary>
                <ul className="mt-1 space-y-0.5">{ai.left_out.map(x => <li key={x.supplier_id}><b>{names[x.supplier_id]}:</b> {x.reason}</li>)}</ul>
              </details>
            )}
          </>
        )}
        {!ai && !busy && !error && <p className="text-slate-500">Not analysed yet. Run the AI for supplier flags and a recommended top 3, or pick by hand below.</p>}
      </div>
    </section>
  );
}
