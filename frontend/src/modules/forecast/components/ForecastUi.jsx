import React from 'react';
import { TrendingUp, TrendingDown, Minus, HelpCircle } from 'lucide-react';

/** "2026-11-30" -> "30 Nov" */
export function shortDay(iso) {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const MOVES = {
  rising: { label: 'Rising', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: TrendingUp },
  falling: { label: 'Falling', cls: 'bg-rose-50 text-rose-700 border-rose-200', Icon: TrendingDown },
  steady: { label: 'Steady', cls: 'bg-ink-100 text-ink-600 border-ink-200', Icon: Minus },
  unclear: { label: 'No clear change', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: HelpCircle },
  unknown: { label: 'Not enough history', cls: 'bg-ink-100 text-ink-600 border-ink-200', Icon: HelpCircle },
};

export function MoveChip({ direction }) {
  const m = MOVES[direction] || MOVES.unknown;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${m.cls}`}>
      <m.Icon className="w-3.5 h-3.5" /> {m.label}
    </span>
  );
}

/** How soon a product runs out, in words. */
export function DaysLeftChip({ stock, daysLeft, horizon = 30 }) {
  let label; let cls;
  if (stock <= 0) { label = 'Out of stock'; cls = 'bg-rose-50 text-rose-700 border-rose-200'; }
  else if (daysLeft == null) { label = `Lasts ${horizon}+ days`; cls = 'bg-ink-100 text-ink-600 border-ink-200'; }
  else if (daysLeft <= 3) { label = `${Math.max(1, Math.round(daysLeft))} day${Math.round(daysLeft) === 1 ? '' : 's'} left`; cls = 'bg-rose-50 text-rose-700 border-rose-200'; }
  else if (daysLeft <= 7) { label = `${Math.round(daysLeft)} days left`; cls = 'bg-amber-50 text-amber-700 border-amber-200'; }
  else { label = `${Math.round(daysLeft)} days left`; cls = 'bg-emerald-50 text-emerald-700 border-emerald-200'; }
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}>{label}</span>;
}

const VERDICTS = {
  'reads well': ['Reliable', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  watch: ['Fair', 'bg-amber-50 text-amber-700 border-amber-200'],
  off: ['Unreliable', 'bg-rose-50 text-rose-700 border-rose-200'],
  'too few sales': ['Too few sales', 'bg-ink-100 text-ink-600 border-ink-200'],
};

export function VerdictChip({ verdict }) {
  const [label, cls] = VERDICTS[verdict] || VERDICTS.watch;
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}>{label}</span>
  );
}

const RISKS = {
  expired: ['Expired', 'bg-rose-50 text-rose-700 border-rose-200'],
  act: ['Act now', 'bg-rose-50 text-rose-700 border-rose-200'],
  watch: ['Watch', 'bg-amber-50 text-amber-700 border-amber-200'],
};

export function RiskChip({ level }) {
  const [label, cls] = RISKS[level] || ['Fine', 'bg-emerald-50 text-emerald-700 border-emerald-200'];
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}>{label}</span>;
}

export const rupees = (n) => (n == null ? '-' : '₹' + Math.round(Number(n)).toLocaleString('en-IN'));
export const pct = (n, digits = 0) => (n == null ? '-' : `${(Number(n) * 100).toFixed(digits)}%`);
