import React from 'react';
import { Button, Notice, StatusBadge } from './ui';
import { dateTime } from '../utils/format';

const TONES = { green: 'green', amber: 'amber', red: 'red' };
const PATTERNS = {
  improving: 'Improving', declining: 'Declining', seasonal_delays: 'Seasonal delays', brand_substitution: 'Sends another brand',
  damage: 'Damage', consistent: 'Consistent', other: 'Pattern',
};

/** Who wrote it. Demo answers are always labelled, so nobody takes them for real advice. */
export function AiSource({ model, fake, at, dark }) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 text-xs ${dark ? 'text-white' : 'text-slate-600'}`}>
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
    <div className="text-xs text-slate-700 border-b border-slate-900 pb-4 mb-4">
      <div className="flex items-center gap-2 font-semibold mb-1.5">AI analysis <AiFlag analysis={analysis} /></div>
      <ul className="list-disc pl-4 space-y-0.5">{analysis.reasons.map(r => <li key={r}>{r}</li>)}</ul>
      {analysis.patterns.map(p => <p key={p.note} className="mt-1.5"><b>{PATTERNS[p.type] || 'Pattern'}:</b> {p.note}</p>)}
      {analysis.data_gaps.length > 0 && <p className="mt-1.5 text-slate-600"><b>Missing data:</b> {analysis.data_gaps.join(' ')}</p>}
    </div>
  );
}

/** The AI's top 3 with its reasons, or why there is none. It only fills in the form below. */
export function AiRecommendation({ ai, names, busy, error, onRun, onUse }) {
  return (
    <section className="border border-slate-900 bg-blue-600 text-white" aria-label="AI recommendation">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="disp text-4xl">{ai ? "The AI's top 3" : 'Get a second opinion'}</h2>
          <div className="mt-1.5 text-sm">{ai ? <AiSource dark model={ai.model} fake={ai.fake} at={ai.generated_at} /> : "The AI reads every supplier's record and explains its top 3."}</div>
        </div>
        <span className="flex flex-wrap gap-2">
          <Button variant={ai ? 'onDark' : 'secondary'} busy={busy} onClick={onRun}>{ai ? 'Ask again' : 'Run AI analysis'}</Button>
          {ai && <Button disabled={ai.stale || busy} onClick={onUse}>Use AI top 3</Button>}
        </span>
      </div>
      <div className="text-sm" aria-live="polite">
        {busy && <p className="px-5 pb-5">Reading the suppliers' records. This can take up to a minute; you can already pick by hand below.</p>}
        {error && !busy && <div className="px-5 pb-5"><Notice>{error} Pick the top 3 by hand below{ai ? '; the earlier AI analysis is still shown' : ''}.</Notice></div>}
        {ai?.stale && !busy && <div className="px-5 pb-5"><Notice>Scores, prices or suppliers changed after this analysis. Ask again to use it.</Notice></div>}
        {ai && (
          <>
            <ol className="grid grid-cols-1 lg:grid-cols-3 gap-px bg-slate-900 border-y border-slate-900 text-slate-900">
              {ai.picks.map(p => (
                <li key={p.supplier_id} className={`flex flex-col bg-white p-5 ${ai.stale ? 'text-slate-500' : ''}`}>
                  <div className="flex items-start gap-3">
                    <span className="disp text-5xl text-blue-600">{p.rank}</span>
                    <b className="disp pt-0.5 text-2xl">{names[p.supplier_id] || `Supplier ${p.supplier_id}`}</b>
                  </div>
                  <p className="mt-3 mb-4 leading-relaxed">{p.rationale}</p>
                  {p.caution && <p className="mt-auto -mx-5 -mb-5 border-t border-slate-900 bg-yellow-300 px-5 py-3 text-slate-900"><b>Careful:</b> {p.caution}</p>}
                </li>
              ))}
            </ol>
            <div className="px-5 py-4 space-y-2">
              <p>{ai.difference_reason ? <><b>Differs from the score order:</b> {ai.difference_reason}</> : 'Same order as the calculated scores.'}</p>
              {ai.left_out.length > 0 && (
                <details>
                  <summary className="cursor-pointer font-bold">Why the others were left out</summary>
                  <ul className="mt-2 space-y-1">{ai.left_out.map(x => <li key={x.supplier_id}><b>{names[x.supplier_id]}:</b> {x.reason}</li>)}</ul>
                </details>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
