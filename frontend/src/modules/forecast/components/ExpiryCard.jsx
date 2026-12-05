import React from 'react';
import { CalendarClock, ShieldCheck } from 'lucide-react';
import { rupees, shortDay } from './ForecastUi';

/*
 * Stock that may not sell before it expires.
 *
 * Batches are sold oldest first against the forecast. Whatever is still on the
 * shelf on its expiry date is "left unsold", and is what is at risk. The
 * figures come from the forecast run; nothing here changes stock.
 */
const LEVELS = {
  expired: ['Expired', 'bg-rose-500/20 text-rose-200 border-rose-300/30'],
  act: ['Act now', 'bg-rose-500/20 text-rose-200 border-rose-300/30'],
  watch: ['Watch', 'bg-amber-400/20 text-amber-200 border-amber-300/30'],
};

function dayWords(n) {
  if (n < 0) return `expired ${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} ago`;
  if (n === 0) return 'expires today';
  return `in ${n} day${n === 1 ? '' : 's'}`;
}

export function ExpiryCard({ rows = [] }) {
  const total = rows.reduce((s, r) => s + (r.value_at_risk || 0), 0);
  const urgent = rows.filter((r) => r.level === 'act' || r.level === 'expired').length;

  return (
    <section className="rise flex-1 rounded-[26px] p-5 text-white relative overflow-hidden bg-gradient-to-br from-ink-900 via-iris-900 to-iris-700">
      <div className="absolute -left-12 -bottom-12 w-44 h-44 rounded-full bg-iris-400/25 blur-3xl" aria-hidden="true" />
      <p className="relative flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-iris-200">
        <CalendarClock className="w-4 h-4" /> Expiry risk
      </p>

      {rows.length === 0 ? (
        <div className="relative mt-3 flex items-start gap-3">
          <span className="shrink-0 w-9 h-9 rounded-full bg-emerald-400/20 text-emerald-300 grid place-items-center"><ShieldCheck className="w-5 h-5" /></span>
          <div>
            <p className="font-bold">Nothing at risk</p>
            <p className="text-xs text-iris-200 leading-relaxed">Every batch with an expiry date sells through in time, even if demand runs a fifth softer than forecast.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="relative mt-2 flex items-end justify-between gap-3">
            <div>
              <p className="text-3xl font-bold tabular-nums">{rupees(total)}</p>
              <p className="text-xs text-iris-200">may be left unsold at expiry</p>
            </div>
            <p className="text-right text-xs text-iris-200">
              {rows.length} batch{rows.length === 1 ? '' : 'es'}<br />{urgent > 0 ? `${urgent} need action` : 'none urgent'}
            </p>
          </div>

          <ul className="relative mt-4 space-y-2 max-h-64 overflow-y-auto pr-1">
            {rows.map((r) => {
              const [label, cls] = LEVELS[r.level] || LEVELS.watch;
              return (
                <li key={r.batch_id} className="rounded-[18px] bg-white/10 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold leading-snug">{r.product_name}</p>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>{label}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-iris-200">
                    Expires {shortDay(r.expiry_date)} · {dayWords(r.days_to_expiry)}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span><b className="tabular-nums text-sm">{r.left_likely}</b> of {r.units} units unsold</span>
                    <b className="tabular-nums text-sm">{rupees(r.value_at_risk)}</b>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-iris-200/90 line-clamp-2" title={r.reason}>{r.reason}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

export default ExpiryCard;
