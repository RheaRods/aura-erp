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
  festival_calendar: 'Festival calendar',
  news_rss: 'News',
  news_discovery: 'News discovery',
  agents_service: 'Agents service',
};

/** Circle showing the 0-100 trend score. */
export function ScoreRing({ score }) {
  const s = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const r = 22;
  const c = 2 * Math.PI * r;
  const color = s >= 60 ? 'text-emerald-500' : s >= 30 ? 'text-amber-500' : 'text-slate-400';
  return (
    <div className="relative w-14 h-14 flex-shrink-0" title={`Trend score ${s} out of 100`}>
      <svg viewBox="0 0 56 56" className="w-14 h-14 -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="5" className="stroke-slate-100" />
        <circle
          cx="28" cy="28" r={r} fill="none" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - s / 100)}
          className={`stroke-current ${color}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-900">{s}</span>
    </div>
  );
}

const DIRECTIONS = {
  increasing: { label: 'Rising', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: TrendingUp },
  decreasing: { label: 'Falling', cls: 'bg-rose-50 text-rose-700 border-rose-200', Icon: TrendingDown },
  stable: { label: 'Steady', cls: 'bg-slate-100 text-slate-600 border-slate-200', Icon: Minus },
  mixed: { label: 'Mixed signals', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: Minus },
};

export function DirectionChip({ direction }) {
  const d = DIRECTIONS[direction] || DIRECTIONS.stable;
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
  normal: 'bg-blue-50 text-blue-700 border-blue-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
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
  pending: ['Pending', 'bg-amber-50 text-amber-700 border-amber-200'],
  approved: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  rejected: ['Rejected', 'bg-rose-50 text-rose-700 border-rose-200'],
  ignored: ['Ignored', 'bg-slate-100 text-slate-600 border-slate-200'],
};

export function StatusChip({ status }) {
  const [label, cls] = STATUSES[status] || [status, STATUSES.ignored[1]];
  return <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold border ${cls}`}>{label}</span>;
}

const ORIGINS = { real: 'Live data', manual: 'Manual calendar', simulated: 'Simulated' };

export function OriginTag({ origin }) {
  const simulated = origin === 'simulated';
  return (
    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${simulated ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
      {ORIGINS[origin] || origin}
    </span>
  );
}

/** Evidence behind a trend: where it came from, whether it is live, and a link when there is one. */
export function EvidenceList({ items }) {
  if (!items || items.length === 0) return <p className="text-xs text-slate-500">No evidence was stored for this trend.</p>;
  return (
    <ul className="space-y-2">
      {items.map((e, i) => (
        <li key={i} className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-3">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="font-semibold text-slate-800">{SOURCE_LABELS[e.source] || e.source}</span>
            <OriginTag origin={e.origin} />
          </div>
          <p className="leading-relaxed">{e.text}</p>
          {e.url && (
            <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-1.5 text-blue-600 hover:underline font-medium">
              Open source <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}