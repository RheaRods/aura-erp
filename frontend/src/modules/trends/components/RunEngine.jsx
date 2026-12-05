import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check, Loader2, Maximize2, Minimize2, Newspaper, Radar, Scale, Search, Video, X,
} from 'lucide-react';
import { Button, ErrorNote, StatusBadge } from '@/modules/procurement/components/ui';
import { trendsApi } from '../trendsApi';

/*
 * The run panel: a frosted panel that slides in from the right while the agent
 * works, and can be folded away to a small badge so the page stays usable.
 *
 * Three steps, each with its own mark, joined by a bar that fills as the work
 * moves along. Every number shown comes back from the step that just finished,
 * so nothing here is for show.
 *
 * This is not the shared Drawer: that one is solid, dims the page behind it and
 * cannot be folded away. Built here from the same colours and shapes, as
 * DESIGN.md allows when a part is missing.
 */

const STEPS = [
  { key: 'search', icon: Radar, name: 'Searching', line: 'Reading news, searches and videos' },
  { key: 'spot', icon: Newspaper, name: 'Spotting', line: 'Finding the products people mean' },
  { key: 'choose', icon: Scale, name: 'Choosing', line: 'Keeping what suits your shop' },
];

const SOURCE_LOOK = {
  news: { icon: Newspaper, label: 'News headlines' },
  google_trends: { icon: Search, label: 'Google Trends, India' },
  youtube: { icon: Video, label: 'YouTube most watched' },
};

/** The three marks with a bar between them that fills as each step finishes. */
function Track({ at, failed }) {
  return (
    <ol className="flex items-start gap-0 list-none m-0 p-0">
      {STEPS.map((s, i) => {
        const done = at > i;
        const now = at === i && !failed;
        const stuck = at === i && failed;
        const Icon = s.icon;
        return (
          <React.Fragment key={s.key}>
            <li className="flex flex-col items-center gap-2 w-[5.5rem] flex-shrink-0" aria-current={now ? 'step' : undefined}>
              <span className={`grid place-items-center w-12 h-12 rounded-[18px] transition-colors duration-500 ${
                done ? 'bg-emerald-50 text-emerald-700'
                : stuck ? 'bg-rose-50 text-rose-600'
                : now ? 'bg-gradient-to-br from-iris-600 to-iris-500 text-white shadow-[0_6px_18px_rgba(85,70,224,0.35)]'
                : 'bg-white/70 text-ink-400'}`}>
                {done ? <Check className="w-5 h-5" />
                  : now ? <Loader2 className="w-5 h-5 animate-spin" />
                  : <Icon className="w-5 h-5" />}
              </span>
              <span className="text-center leading-tight">
                <span className={`block text-[13px] font-bold ${done || now ? 'text-ink-900' : 'text-ink-500'}`}>{s.name}</span>
              </span>
            </li>
            {i < STEPS.length - 1 && (
              <li className="flex-1 min-w-0 pt-[22px]" aria-hidden="true">
                <span className="block h-1.5 rounded-full bg-white/70 overflow-hidden">
                  <span
                    className="block h-full rounded-full bg-gradient-to-r from-iris-600 to-iris-500 transition-[width] duration-700 ease-out"
                    style={{ width: at > i ? '100%' : at === i ? '45%' : '0%' }}
                  />
                </span>
              </li>
            )}
          </React.Fragment>
        );
      })}
    </ol>
  );
}

function SourceRow({ status }) {
  const look = SOURCE_LOOK[status.source] || { icon: Radar, label: status.source };
  const Icon = look.icon;
  const tone = status.status === 'ok' ? 'green' : status.status === 'unavailable' ? 'amber' : 'red';
  return (
    <li className="flex items-start gap-3 rounded-[20px] bg-white/80 px-4 py-3">
      <span className="grid place-items-center w-9 h-9 flex-shrink-0 rounded-[14px] bg-iris-50 text-iris-600">
        <Icon className="w-[18px] h-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="font-semibold text-ink-900">{look.label}</span>
          <StatusBadge tone={tone} label={status.status === 'ok' ? 'read' : status.status} />
        </span>
        <span className="block text-[13px] text-ink-500 mt-0.5">{status.detail || status.error || ''}</span>
      </span>
    </li>
  );
}

function Block({ title, children }) {
  return (
    <section className="mb-4">
      <h3 className="text-[13px] font-bold text-ink-500 mb-2">{title}</h3>
      {children}
    </section>
  );
}

export function RunEngine({ open, onClose, onFinished, region = 'Goa' }) {
  const [at, setAt] = useState(0);
  const [sources, setSources] = useState(null);
  const [collect, setCollect] = useState(null);
  const [extract, setExtract] = useState(null);
  const [analyze, setAnalyze] = useState(null);
  const [error, setError] = useState(null);
  const [small, setSmall] = useState(false);
  const started = useRef(false);

  const run = useCallback(async () => {
    setError(null);
    try {
      setAt(0);
      const one = await trendsApi.runStart(region);
      setSources(one.sources || []);
      setCollect(one.counts || {});

      setAt(1);
      const two = await trendsApi.runExtract(one.run_id);
      setExtract(two);

      setAt(2);
      const three = await trendsApi.runAnalyze(one.run_id);
      setAnalyze(three);
      setAt(3);
    } catch (e) {
      setError(e.message || 'The engine could not finish.');
    }
  }, [region]);

  useEffect(() => {
    if (open && !started.current) {
      started.current = true;
      run();
    }
    if (!open) {
      started.current = false;
      setAt(0); setSmall(false);
      setSources(null); setCollect(null); setExtract(null); setAnalyze(null); setError(null);
    }
  }, [open, run]);

  // Esc folds it away rather than throwing the run out.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setSmall(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const done = at === 3;
  const stepName = done ? 'Done' : STEPS[Math.min(at, 2)].name;

  // Folded: a small badge at the edge, so the page underneath stays usable.
  if (small) {
    return (
      <button
        type="button"
        onClick={() => setSmall(false)}
        aria-label="Show the trend engine"
        className="slide-in fixed right-4 bottom-4 z-40 flex items-center gap-3 rounded-full border border-white/60 bg-white/75 backdrop-blur-xl px-4 py-3 shadow-[0_12px_40px_rgba(40,34,110,0.18)] hover:bg-white/90 transition-colors"
      >
        <span className={`grid place-items-center w-9 h-9 rounded-[14px] ${
          error ? 'bg-rose-50 text-rose-600' : done ? 'bg-emerald-50 text-emerald-700' : 'bg-gradient-to-br from-iris-600 to-iris-500 text-white'}`}>
          {error ? <X className="w-[18px] h-[18px]" />
            : done ? <Check className="w-[18px] h-[18px]" />
            : <Loader2 className="w-[18px] h-[18px] animate-spin" />}
        </span>
        <span className="text-left">
          <span className="block text-sm font-bold text-ink-900">{error ? 'Engine stopped' : done ? 'Ready for you' : `${stepName}…`}</span>
          <span className="block text-[13px] text-ink-500">{error ? 'tap to see why' : done ? 'tap to see the results' : `step ${Math.min(at + 1, 3)} of 3`}</span>
        </span>
        <Maximize2 className="w-4 h-4 text-ink-500" />
      </button>
    );
  }

  return (
    <aside
      className="slide-in fixed inset-y-0 right-0 z-40 w-full max-w-2xl flex flex-col border-l border-white/60 bg-white/70 backdrop-blur-2xl shadow-[0_0_60px_rgba(40,34,110,0.22)] sm:rounded-l-[30px] overflow-hidden"
      role="region"
      aria-label="Trend engine progress"
    >
      <header className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-6 pb-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight text-ink-900 leading-tight">Trend engine</h2>
          <p className="text-sm text-ink-500 mt-1">The agent reads the outside world, then decides what matters here.</p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <button type="button" onClick={() => setSmall(true)} aria-label="Hide this, keep running"
            className="grid place-items-center w-10 h-10 rounded-full bg-white/80 text-ink-600 hover:text-ink-900">
            <Minimize2 className="w-[18px] h-[18px]" />
          </button>
          <button type="button" onClick={onClose} aria-label="Close"
            className="grid place-items-center w-10 h-10 rounded-full bg-white/80 text-ink-600 hover:text-ink-900">
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className="px-5 sm:px-6 pb-5">
        <div className="rounded-[26px] bg-white/60 border border-white/70 px-5 py-5">
          <Track at={at} failed={Boolean(error)} />
          <p className="text-center text-[13px] text-ink-500 mt-3">
            {error ? 'Stopped. Nothing was saved.' : done ? 'Finished. Everything below is saved.' : STEPS[Math.min(at, 2)].line}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-6">
        {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}

        {sources && (
          <Block title={`SEARCHING — ${collect?.articles ?? 0} headlines after removing repeats`}>
            <ul className="space-y-2 list-none m-0 p-0">
              {sources.map((s) => <SourceRow key={s.source} status={s} />)}
            </ul>
          </Block>
        )}

        {extract && (
          <Block title={`SPOTTING — ${extract.counts?.candidates ?? 0} products named${extract.counts?.blocked ? `, ${extract.counts.blocked} you blocked` : ''}`}>
            <div className="flex flex-wrap gap-1.5">
              {(extract.candidates || []).map((c) => (
                <span key={c.name} className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1 text-[13px] font-semibold text-ink-800 capitalize">
                  {c.name}
                  <span className="text-ink-500 font-normal tabular-nums">{c.mentions}</span>
                </span>
              ))}
            </div>
          </Block>
        )}

        {analyze && (
          <Block title={`CHOOSING — ${analyze.counts?.kept ?? 0} kept, ${analyze.counts?.dropped ?? 0} let go`}>
            <ul className="space-y-2 list-none m-0 p-0">
              {(analyze.kept || []).map((k) => (
                <li key={k.name} className="flex items-start gap-2.5 rounded-[20px] bg-emerald-50/90 px-4 py-2.5">
                  <Check className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink-900 capitalize">{k.name}</span>
                    <span className="block text-[13px] text-ink-600">{k.reason}</span>
                  </span>
                </li>
              ))}
            </ul>
            {(analyze.dropped || []).length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-[13px] font-semibold text-iris-600">
                  {analyze.dropped.length} the agent let go, and why
                </summary>
                <ul className="mt-2 space-y-1.5 list-none m-0 p-0">
                  {analyze.dropped.map((d) => (
                    <li key={d.name} className="flex items-start gap-2.5 rounded-[20px] bg-white/80 px-4 py-2.5">
                      <X className="w-4 h-4 text-ink-400 flex-shrink-0 mt-0.5" />
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink-700 capitalize">{d.name}</span>
                        <span className="block text-[13px] text-ink-500">{d.reason}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Block>
        )}

        {done && analyze && (
          <div className="rounded-[26px] bg-gradient-to-br from-[#5b50d3] to-[#6a5fdb] text-white p-5">
            <h3 className="text-[1.75rem] font-bold tracking-tight leading-tight">Ready for you</h3>
            <p className="text-white/90 mt-1">
              {analyze.counts?.recommendations ?? 0} you already stock, {analyze.counts?.new_product_ideas ?? 0} new to you.
              Nothing has been ordered.
            </p>
          </div>
        )}
      </div>

      <footer className="px-5 sm:px-6 py-4 bg-white/70 border-t border-white/70 flex flex-wrap gap-2 justify-end">
        {!done && !error && <Button onClick={() => setSmall(true)}>Hide, keep running</Button>}
        <Button onClick={onClose}>Close</Button>
        {error && <Button variant="primary" onClick={run}>Try again</Button>}
        {done && <Button variant="primary" onClick={() => { onFinished(); onClose(); }}>See the cards</Button>}
      </footer>
    </aside>
  );
}

export default RunEngine;
