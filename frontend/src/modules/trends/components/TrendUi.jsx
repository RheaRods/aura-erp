import React from 'react';
import { TrendingUp, TrendingDown, Minus, ExternalLink } from 'lucide-react';

/** Backend times are UTC "YYYY-MM-DD HH:MM:SS". Show them in the viewer's local time. */
export function formatUtc(ts) {
  if (!ts) return '';
  const d = new Date(String(ts).replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime())
    ? String(ts)
    : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export const SOURCE_LABELS = {
  festival: 'Festival calendar',
  news: 'News',
  google_trends: 'Google Trends',
  youtube: 'YouTube',
  festival_calendar: 'Festival calendar',
  news_rss: 'News',
  news_discovery: 'News discovery',
  agents_service: 'Agents service',
};

/*
 * The trend score out of 10.
 *
 * The engine stores it 0-100, because that is the scale the scoring rules add
 * up on. People read a mark out of 10 more easily, so it is divided here for
 * display only -- the stored number is untouched, and the title says both.
 */
export function ScoreRing({ score, size = 'w-14 h-14' }) {
  const raw = Math.max(0, Math.min(100, Number(score) || 0));
  const outOfTen = (raw / 10).toFixed(1);
  const r = 22;
  const c = 2 * Math.PI * r;
  const color = raw >= 60 ? 'text-emerald-500' : raw >= 30 ? 'text-amber-500' : 'text-ink-400';
  return (
    <div className={`relative flex-shrink-0 ${size}`} title={`Trend score ${outOfTen} out of 10 (${Math.round(raw)}/100 on the engine's own scale)`}>
      <svg viewBox="0 0 56 56" className={`-rotate-90 ${size}`}>
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="5" className="stroke-ink-100" />
        <circle
          cx="28" cy="28" r={r} fill="none" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - raw / 100)}
          className={`stroke-current ${color}`}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-sm font-bold text-ink-900">{outOfTen}</span>
        <span className="text-[9px] font-semibold text-ink-500 mt-0.5">/10</span>
      </span>
    </div>
  );
}

const DIRECTIONS = {
  increasing: { label: 'Rising', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: TrendingUp },
  decreasing: { label: 'Falling', cls: 'bg-rose-50 text-rose-700 border-rose-200', Icon: TrendingDown },
  stable: { label: 'Steady', cls: 'bg-ink-100 text-ink-600 border-ink-200', Icon: Minus },
  mixed: { label: 'Mixed signals', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: Minus },
  unknown: { label: 'Not measured', cls: 'bg-ink-100 text-ink-600 border-ink-200', Icon: Minus },
};

export function DirectionChip({ direction }) {
  const d = DIRECTIONS[direction] || DIRECTIONS.unknown;
  const Icon = d.Icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${d.cls}`}>
      <Icon className="w-3.5 h-3.5" /> {d.label}
    </span>
  );
}

const PRIORITIES = {
  urgent: 'bg-rose-50 text-rose-700 border-rose-200',
  high: 'bg-amber-50 text-amber-700 border-amber-200',
  normal: 'bg-iris-50 text-iris-700 border-iris-200',
  low: 'bg-ink-100 text-ink-600 border-ink-200',
};

export function PriorityChip({ priority }) {
  const p = priority || 'normal';
  return (
    <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold border capitalize ${PRIORITIES[p] || PRIORITIES.normal}`}>
      {p} priority
    </span>
  );
}

const STATUSES = {
  pending: ['To review', 'bg-amber-50 text-amber-700 border-amber-200'],
  approved: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  rejected: ['Not now', 'bg-rose-50 text-rose-700 border-rose-200'],
  ignored: ['Never again', 'bg-ink-100 text-ink-600 border-ink-200'],
};

export function StatusChip({ status }) {
  const [label, cls] = STATUSES[status] || [status, STATUSES.ignored[1]];
  return <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold border ${cls}`}>{label}</span>;
}

const ORIGINS = { real: 'Live data', manual: 'Manual calendar', simulated: 'Simulated' };

export function OriginTag({ origin }) {
  const simulated = origin === 'simulated';
  return (
    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
      simulated ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-ink-50 text-ink-500 border-ink-200'
    }`}>
      {ORIGINS[origin] || origin}
    </span>
  );
}

/** Evidence behind a trend: where it came from, whether it is live, and a link when there is one. */
export function EvidenceList({ items }) {
  if (!items || items.length === 0) {
    return <p className="text-xs text-ink-500">No evidence was stored for this trend.</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((e, i) => (
        <li key={i} className="text-xs text-ink-600 bg-ink-50 border border-ink-100 rounded-[16px] p-3">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="font-semibold text-ink-800">{SOURCE_LABELS[e.source] || e.source}</span>
            <OriginTag origin={e.origin} />
          </div>
          <p className="leading-relaxed">{e.text}</p>
          {e.url && (
            <a
              href={e.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 mt-1.5 text-iris-600 hover:underline font-semibold"
            >
              Open source <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

/*
 * How the run splits between products already on the shelves and ones new to
 * the shop. Two slices only, so a ring reads honestly here: each slice is a
 * share of one whole, and the exact counts sit in the legend beside it rather
 * than being left to the eye. Colour is never the only carrier -- every slice
 * is named and numbered.
 *
 * Tapping a slice, or its line in the legend, lifts it out of the ring and
 * puts its own figure in the middle; tapping again puts the total back. The
 * legend lines are real buttons, so the same thing works from the keyboard.
 *
 * When one side is empty the ring is drawn as a single unbroken circle, since
 * a gap would suggest a slice that is not there.
 */
export function KindSplitDonut({ stocked = 0, fresh = 0 }) {
  const [active, setActive] = React.useState(null);

  const total = stocked + fresh;
  const R = 52;
  const C = 2 * Math.PI * R;
  const GAP = total && stocked && fresh ? 5 : 0;   // breathing room between slices
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);

  const slices = [
    { key: 'stocked', label: 'Already stocked', n: stocked, colour: '#059669', swatch: 'bg-emerald-600', ink: 'text-emerald-700' },
    { key: 'fresh', label: 'New to you', n: fresh, colour: '#5546e0', swatch: 'bg-iris-600', ink: 'text-iris-700' },
  ];
  const shown = slices.find((s) => s.key === active) || null;
  const toggle = (key) => setActive((was) => (was === key ? null : key));

  // Each arc's own geometry, worked out once so the slice and the lift agree.
  let walked = 0;
  const arcs = slices.filter((s) => s.n > 0).map((s) => {
    const frac = s.n / total;
    const start = walked;
    walked += frac;
    const mid = (start + frac / 2) * 2 * Math.PI;   // SVG coords: 0 is at 3 o'clock
    return { ...s, len: Math.max(frac * C - GAP, 1), offset: -start * C, mid };
  });

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-[140px] h-[140px]">
        <svg
          viewBox="0 0 140 140"
          className="w-[140px] h-[140px] -rotate-90 overflow-visible"
          role="img"
          aria-label={`${stocked} already stocked, ${fresh} new to you`}
        >
          <circle cx="70" cy="70" r={R} fill="none" strokeWidth="18" className="stroke-ink-100" />
          {arcs.map((a) => {
            const on = active === a.key;
            const lift = on ? 6 : 0;
            return (
              <circle
                key={a.key}
                cx="70" cy="70" r={R} fill="none" strokeLinecap="round"
                stroke={a.colour}
                strokeWidth={on ? 23 : 18}
                strokeDasharray={`${a.len} ${C - a.len}`}
                strokeDashoffset={a.offset}
                transform={`translate(${Math.cos(a.mid) * lift} ${Math.sin(a.mid) * lift})`}
                opacity={active && !on ? 0.35 : 1}
                onClick={() => toggle(a.key)}
                className="cursor-pointer motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.34,1.1,0.37,1)]"
              />
            );
          })}
        </svg>

        <span className="absolute inset-0 flex flex-col items-center justify-center leading-none pointer-events-none">
          <span className={`text-2xl font-bold tabular-nums ${shown ? shown.ink : 'text-ink-900'}`}>
            {shown ? shown.n : total}
          </span>
          <span className="text-xs text-ink-500 mt-1 px-5 text-center">
            {shown ? `${pct(shown.n)}%` : 'in this run'}
          </span>
        </span>
      </div>

      <ul className="w-full space-y-1">
        {slices.map((s) => {
          const on = active === s.key;
          return (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => toggle(s.key)}
                aria-pressed={on}
                className={`w-full flex items-center gap-2 text-sm px-2 py-1.5 rounded-[14px] transition-colors ${
                  on ? 'bg-ink-50' : 'hover:bg-ink-50'
                } ${active && !on ? 'opacity-50' : ''}`}
              >
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${s.swatch}`} aria-hidden="true" />
                <span className={`flex-1 text-left truncate ${on ? 'font-semibold text-ink-900' : 'text-ink-600'}`}>
                  {s.label}
                </span>
                <span className="font-semibold text-ink-900 tabular-nums">{s.n}</span>
                <span className="w-10 text-right text-ink-500 tabular-nums">{pct(s.n)}%</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
