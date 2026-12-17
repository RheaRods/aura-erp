import React from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Notice, StatusBadge } from './ui';
import { Avatar } from './board';
import { dateTime } from '../utils/format';

const TONES = { green: 'green', amber: 'amber', red: 'red' };
const PATTERNS = {
  improving: 'Improving', declining: 'Declining', seasonal_delays: 'Seasonal delays', brand_substitution: 'Sends another brand',
  damage: 'Damage', consistent: 'Consistent', other: 'Pattern',
};

/** Who wrote it. Demo answers are always labelled, so nobody takes them for real advice. */
export function AiSource({ model, fake, at, dark }) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 text-xs ${dark ? 'text-white/85' : 'text-ink-500'}`}>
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
    <div className="text-xs text-ink-700 border border-iris-200 bg-white rounded-2xl p-3 mb-3">
      <div className="flex items-center gap-2 font-semibold mb-1.5"><Sparkles className="w-3.5 h-3.5 text-iris-600" /> AI analysis <AiFlag analysis={analysis} /></div>
      <ul className="list-disc pl-4 space-y-0.5">{analysis.reasons.map(r => <li key={r}>{r}</li>)}</ul>
      {analysis.patterns.map(p => <p key={p.note} className="mt-1.5"><b>{PATTERNS[p.type] || 'Pattern'}:</b> {p.note}</p>)}
      {analysis.data_gaps.length > 0 && <p className="mt-1.5 text-ink-500"><b>Missing data:</b> {analysis.data_gaps.join(' ')}</p>}
    </div>
  );
}

/** The AI's top 3 with its reasons, or why there is none. It only fills in the form below. */
export function AiRecommendation({ ai, names, busy, error, onRun, onUse }) {
  return (
    <section className="rise rounded-[30px] bg-gradient-to-br from-[#5b50d3] to-[#6a5fdb] text-white p-5 md:p-6" aria-label="AI recommendation">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid place-items-center w-11 h-11 rounded-2xl bg-white text-iris-600"><Sparkles className={`w-5 h-5 ${busy ? 'motion-safe:animate-pulse' : ''}`} /></span>
          <div>
            <h2 className="text-xl font-bold leading-tight">{ai ? 'The AI would pick these three' : 'Ask the AI for a second opinion'}</h2>
            {ai ? <AiSource dark model={ai.model} fake={ai.fake} at={ai.generated_at} /> : <p className="text-sm text-white/90">It reads every supplier's record and explains its top 3.</p>}
          </div>
        </div>
        <span className="flex flex-wrap gap-2">
          <Button variant={ai ? 'glass' : 'white'} busy={busy} onClick={onRun}>{!busy && <Sparkles className="w-4 h-4" />} {ai ? 'Ask again' : 'Run AI analysis'}</Button>
          {ai && <Button variant="white" disabled={ai.stale || busy} onClick={onUse}>Use AI top 3</Button>}
        </span>
      </div>
      <div className="space-y-3 text-sm empty:hidden" aria-live="polite">
        {busy && <p className="mt-4 text-white/90">Reading the suppliers' records. This can take up to a minute; you can already pick by hand below.</p>}
        {error && !busy && <div className="mt-4"><Notice>{error} Pick the top 3 by hand below{ai ? '; the earlier AI analysis is still shown' : ''}.</Notice></div>}
        {ai?.stale && !busy && <div className="mt-4"><Notice>Scores, prices or suppliers changed after this analysis. Ask again to use it.</Notice></div>}
        {ai && (
          <>
            <ol className={`mt-5 grid grid-cols-1 lg:grid-cols-3 gap-3 ${ai.stale ? 'opacity-60' : ''}`}>
              {ai.picks.map(p => {
                const name = names[p.supplier_id] || `Supplier ${p.supplier_id}`;
                return (
                  <li key={p.supplier_id} className="rounded-[22px] bg-white/[0.14] p-4">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={name} />
                      <div className="min-w-0"><b className="block text-base leading-tight">{name}</b><span className="text-white/85">Number {p.rank}</span></div>
                    </div>
                    <p className="mt-3 leading-relaxed text-white/95">{p.rationale}</p>
                    {p.caution && <p className="mt-3 rounded-2xl bg-amber-100 px-3 py-2 text-amber-900"><b>Careful:</b> {p.caution}</p>}
                  </li>
                );
              })}
            </ol>
            <p className="text-white/90">
              {ai.difference_reason ? <><b>Differs from the score order:</b> {ai.difference_reason}</> : 'Same order as the calculated scores.'}
            </p>
            {ai.left_out.length > 0 && (
              <details className="text-white/90">
                <summary className="cursor-pointer font-semibold">Why the others were left out</summary>
                <ul className="mt-2 space-y-1">{ai.left_out.map(x => <li key={x.supplier_id}><b>{names[x.supplier_id]}:</b> {x.reason}</li>)}</ul>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  );
}
