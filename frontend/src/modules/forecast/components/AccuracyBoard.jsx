import React, { useState } from 'react';
import { Gauge } from 'lucide-react';
import { TabSwitch } from '@/components/ui/TabSwitch';
import { inrShort } from '@/components/charts/Charts';
import { shortDay, VerdictChip, pct } from './ForecastUi';

/*
 * Accuracy: can you trust the forecast?
 *
 * Written for a manager, not a statistician. The forecast is replayed on past
 * weeks: for each week it is made using only what was known at the start of
 * that week, then set against what really sold. This checks the method; it is
 * not a record of forecasts that were acted on. That record builds up as runs
 * are stored.
 *
 *   headline      three big numbers.
 *   product board every product, how far off its week was, and a plain verdict.
 *   progress      coloured rings: how many products are reliable, fair, not.
 *   graph         the whole shop, week by week: forecast against sold.
 *   weekday       click a day to see what its number means.
 *
 * A product selling under about ten units a week is not judged: luck alone
 * moves such a week by more than the verdict bands, so any verdict would be
 * noise.
 */
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const HATCH = 'repeating-linear-gradient(135deg, #d3cdff 0 3px, #f3f1ff 3px 7px)';
const MIN_WEEK = 10;

function counts(t) {
  const good = t.summary['reads well'] || 0;
  const watch = t.summary.watch || 0;
  const off = t.summary.off || 0;
  const few = t.summary['too few sales'] || 0;
  return { good, watch, off, few, judged: good + watch + off, all: good + watch + off + few };
}

export function AccuracyBoard({ data }) {
  const t = data.track;
  if (!t || t.error) {
    return (
      <section className="rise bg-white rounded-[26px] p-6 text-center">
        <Gauge className="w-8 h-8 mx-auto text-iris-500" />
        <h2 className="mt-2 text-lg font-bold text-ink-900">Not enough history yet to check</h2>
        <p className="text-sm text-ink-500">{t?.error || 'The forecast needs about five weeks of sales before it can be checked against what sold.'}</p>
      </section>
    );
  }
  const weeks = t.weeks || [];
  return (
    <div className="space-y-4">
      <Headline t={t} weeks={weeks} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 min-w-0"><ProductTable t={t} /></div>
        <div className="lg:col-span-4 min-w-0"><Progress t={t} weeks={weeks} /></div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {weeks.length > 0 && <div className="lg:col-span-8 min-w-0"><WeekBars weeks={weeks} /></div>}
        <div className={`${weeks.length > 0 ? 'lg:col-span-4' : 'lg:col-span-12'} min-w-0`}><Help t={t} weeks={weeks} /></div>
      </div>
      <Weekdays data={data} />
    </div>
  );
}

/* ----------------------------------------------------------------- Headline */

function Big({ label, value, note, dark }) {
  return (
    <section className={`rise rounded-[26px] p-5 ${dark ? 'text-white bg-gradient-to-br from-iris-600 to-iris-800' : 'bg-white'}`}>
      <p className={`text-[11px] font-semibold uppercase tracking-wide ${dark ? 'text-iris-200' : 'text-ink-500'}`}>{label}</p>
      <p className={`mt-1 text-4xl font-bold tabular-nums ${dark ? '' : 'text-iris-700'}`}>{value}</p>
      <p className={`mt-1 text-sm ${dark ? 'text-iris-200' : 'text-ink-500'}`}>{note}</p>
    </section>
  );
}

function Headline({ t, weeks }) {
  const worst = weeks.length ? Math.max(...weeks.map((w) => Math.abs(w.miss ?? 0))) : null;
  const bias = t.overall_bias;
  const c = counts(t);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {worst != null ? (
        <Big dark label="Whole shop, worst week" value={pct(worst)}
             note="away from what really sold, with every product added together" />
      ) : (
        // A run saved before the weekly check existed has no shop-level weeks. "Update forecast" adds them.
        <Big dark label="Products that can be relied on" value={`${c.good + c.watch} of ${c.judged}`}
             note="were forecast within 40% of what sold in a week" />
      )}
      <Big label="Typical product" value={pct(t.median_error)}
           note="away from what sold in a week. Half are closer, half further" />
      <Big label="Too high or too low?" value={Math.abs(bias) < 0.02 ? 'Neither' : `${Math.abs(bias * 100).toFixed(1)}% ${bias >= 0 ? 'high' : 'low'}`}
           note={Math.abs(bias) < 0.05 ? 'the forecast is not leaning either way' : bias > 0 ? 'it may suggest slightly too much stock' : 'it may suggest slightly too little stock'} />
    </div>
  );
}

/* ----------------------------------------------------------------- Progress */

function Ring({ value }) {
  const R = 30; const C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 80 80" className="w-16 h-16 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="40" cy="40" r={R} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="8" />
      <circle cx="40" cy="40" r={R} fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round"
              strokeDasharray={`${Math.max(0, Math.min(1, value)) * C} ${C}`} />
      <text x="40" y="40" transform="rotate(90 40 40)" textAnchor="middle" dominantBaseline="central"
            fontSize="17" fontWeight="700" fill="#fff">{Math.round(value * 100)}%</text>
    </svg>
  );
}

function Progress({ t, weeks }) {
  const c = counts(t);
  const total = Math.max(c.all, 1);
  const avgMiss = weeks.length ? weeks.reduce((s, w) => s + Math.abs(w.miss ?? 0), 0) / weeks.length : null;
  const cards = [
    { title: 'Reliable', sub: `${c.good} of ${c.all} products. Within 20% of what sold`, v: c.good / total, cls: 'from-emerald-400 to-teal-600' },
    { title: 'Fair', sub: `${c.watch} of ${c.all} products. Within 40%, use with care`, v: c.watch / total, cls: 'from-amber-400 to-orange-600' },
    { title: 'Unreliable', sub: `${c.off} of ${c.all} products. More than 40% away`, v: c.off / total, cls: 'from-rose-400 to-rose-700' },
  ];
  if (c.few > 0) cards.push({ title: 'Too few sales', sub: `${c.few} of ${c.all} products sell under ${MIN_WEEK} a week, too few to judge`, v: c.few / total, cls: 'from-ink-500 to-ink-800' });
  if (avgMiss != null) cards.push({ title: 'Whole shop', sub: `On average a week is ${pct(avgMiss)} away`, v: Math.max(0, 1 - avgMiss), cls: 'from-iris-500 to-iris-800' });
  const lowShare = t.products.length ? t.products.filter((r) => r.per_week != null && r.per_week < 40).length / t.products.length : 0;
  return (
    <section>
      <div className="flex items-center justify-between px-1 mb-3">
        <h2 className="text-lg font-bold text-ink-900">Can you trust it?</h2>
        <span className="text-xs text-ink-500">share of products</span>
      </div>
      <div className="space-y-2.5">
        {cards.map((x) => (
          <div key={x.title} className={`rise rounded-[22px] p-3.5 text-white bg-gradient-to-br ${x.cls} flex items-center gap-3.5`}>
            <Ring value={x.v} />
            <div className="min-w-0">
              <p className="text-base font-bold leading-tight">{x.title}</p>
              <p className="text-xs text-white/85 leading-snug">{x.sub}</p>
            </div>
          </div>
        ))}
      </div>
      {c.good === 0 && (
        <p className="mt-3 rounded-[18px] bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
          No product is reliable yet. {lowShare >= 0.5
            ? 'Most products sell only a few units a day, and at that size chance alone moves a week by more than 20%.'
            : 'Their weeks came out more than 20% away from the forecast.'} It gets better with more weeks of sales.
        </p>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- Week bars */

function WeekBars({ weeks }) {
  const [hot, setHot] = useState(null);
  const max = Math.max(...weeks.flatMap((w) => [w.forecast, w.actual]), 1);
  const worst = Math.max(...weeks.map((w) => Math.abs(w.miss ?? 0)));
  const H = 190;
  return (
    <section className="rise bg-white rounded-[26px] p-5 h-full">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Whole shop, in rupees</p>
      <h2 className="text-xl font-bold text-ink-900 leading-tight">What the forecast said against what really sold</h2>
      <p className="mt-1 text-sm text-ink-600">
        Even in its worst week, the forecast was within <b className="text-ink-900">{pct(worst)}</b> of what sold.
      </p>

      <div className="mt-5 grid gap-3" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.map((w, i) => {
          const over = w.miss != null && w.miss > 0;
          return (
            <div key={w.start} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}
                 className={`rounded-[20px] px-2 pt-3 pb-3 text-center transition-colors ${hot === i ? 'bg-iris-50' : ''}`}>
              <div className="flex items-end justify-center gap-2" style={{ height: H }}>
                <div className="flex flex-col items-center justify-end h-full">
                  <span className="text-[11px] font-semibold tabular-nums text-ink-600 mb-1">{inrShort(w.forecast)}</span>
                  <div className="w-9 sm:w-11 rounded-t-[14px] rounded-b-[6px] border border-iris-200" style={{ height: `${(w.forecast / max) * (H - 22)}px`, background: HATCH }} />
                </div>
                <div className="flex flex-col items-center justify-end h-full">
                  <span className="text-[11px] font-semibold tabular-nums text-ink-900 mb-1">{inrShort(w.actual)}</span>
                  <div className="w-9 sm:w-11 rounded-t-[14px] rounded-b-[6px] bg-gradient-to-b from-iris-600 to-iris-800" style={{ height: `${(w.actual / max) * (H - 22)}px` }} />
                </div>
              </div>
              <p className="mt-2 text-xs text-ink-500">{shortDay(w.start)} to {shortDay(w.end)}</p>
              {w.miss != null && (
                <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${Math.abs(w.miss) <= 0.1 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                  {pct(Math.abs(w.miss))} {over ? 'too high' : 'too low'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-600">
        <span className="inline-flex items-center gap-2"><i className="w-4 h-3 rounded-sm border border-iris-200" style={{ background: HATCH }} />What the forecast said</span>
        <span className="inline-flex items-center gap-2"><i className="w-4 h-3 rounded-sm bg-iris-700" />What really sold</span>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------- Help */

function Help({ t, weeks }) {
  const [tab, setTab] = useState('check');
  const bias = t.overall_bias;
  const shopMiss = weeks.length ? Math.max(...weeks.map((w) => Math.abs(w.miss ?? 0))) : null;
  const text = {
    check: 'The forecast goes back to the start of each past week, predicts that week using only what was known then, and is compared with what really sold. It checks how good the method is.',
    marks: `Reliable: a product's week came within 20% of the forecast. Fair: within 40%, so use it with care. Unreliable: further out. A product selling under ${MIN_WEEK} a week is not judged, because chance alone swings so few sales.`,
    shop: shopMiss != null
      ? `Taking the whole shop, every week came within ${pct(shopMiss)}. That is much closer than single products, because one product's high week cancels another's low one. Order for the shop with confidence, for single items with care.`
      : 'Taking the whole shop, the forecast is much closer than for single products, because one product\'s high week cancels another\'s low one.',
    lean: `Over every product, the forecast came in ${Math.abs(bias * 100).toFixed(1)}%${bias >= 0 ? ' above' : ' below'} what sold. ${Math.abs(bias) < 0.05 ? 'That is too small to matter: it is not leaning either way.' : bias > 0 ? 'It leans high, so it may suggest a little too much stock.' : 'It leans low, so it may suggest a little too little stock.'}`,
  };
  return (
    <section className="rise rounded-[26px] bg-iris-50 p-5 h-full">
      <p className="text-xs font-bold uppercase tracking-wide text-iris-700 mb-3">What does this mean?</p>
      <TabSwitch tone="light" label="Explanations" value={tab} onChange={setTab} tabs={[
        { value: 'check', label: 'How it is checked' },
        { value: 'marks', label: 'The verdicts' },
        { value: 'shop', label: 'Shop or product' },
        { value: 'lean', label: 'High or low' },
      ]} />
      <p className="mt-4 text-sm leading-relaxed text-ink-700">{text[tab]}</p>
    </section>
  );
}

/* -------------------------------------------------------------------- Table */

function ProductTable({ t }) {
  const [all, setAll] = useState(false);
  const judged = t.products.filter((r) => r.verdict !== 'too few sales');
  const rows = all ? t.products : judged.slice(-10).reverse();
  const worst = Math.max(...t.products.map((r) => r.error), 0.01);
  const bar = (v) => (v === 'off' ? 'bg-rose-400' : v === 'watch' ? 'bg-amber-300' : v === 'too few sales' ? 'bg-ink-300' : 'bg-emerald-400');
  return (
    <section className="rise bg-white rounded-[26px] p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-3">
        <div>
          <h2 className="text-lg font-bold text-ink-900">Product board</h2>
          <p className="text-sm text-ink-500">
            {all ? 'Every product, closest forecast first.' : 'The ten products that are hardest to forecast.'} Forecast and sold are units over the checked weeks.
          </p>
        </div>
        <button type="button" onClick={() => setAll(!all)}
                className="rounded-full bg-iris-50 hover:bg-iris-100 px-4 py-2 text-sm font-semibold text-iris-700 transition-colors">
          {all ? 'Show only the ten hardest' : `Show all ${t.products.length} products`}
        </button>
      </div>
      <div className="overflow-auto max-h-[34rem]">
        <table className="w-full text-sm border-separate border-spacing-y-2 min-w-[640px]">
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-ink-500">
              <th className="px-4 pb-1 font-semibold">Product</th>
              <th className="px-4 pb-1 font-semibold text-right">Sells a week</th>
              <th className="px-4 pb-1 font-semibold text-right">Forecast</th>
              <th className="px-4 pb-1 font-semibold text-right">Sold</th>
              <th className="px-4 pb-1 font-semibold">How far off</th>
              <th className="px-4 pb-1 font-semibold">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product_id} className="bg-ink-50 hover:bg-iris-50 transition-colors">
                <td className="px-4 py-3 rounded-l-[18px] font-bold text-ink-900">{r.product_name}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.per_week == null ? '-' : Math.round(r.per_week)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{Math.round(r.forecast)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{Math.round(r.actual)}</td>
                <td className="px-4 py-3 w-48">
                  <div className="flex items-center gap-3">
                    <div className="h-2 flex-1 rounded-full bg-white overflow-hidden">
                      <div className={`h-2 rounded-full ${bar(r.verdict)}`} style={{ width: `${Math.min(100, (r.error / worst) * 100)}%` }} />
                    </div>
                    <span className="w-10 text-right font-semibold tabular-nums text-ink-900">{pct(r.error)}</span>
                  </div>
                </td>
                <td className="px-4 py-3 rounded-r-[18px]"><VerdictChip verdict={r.verdict} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- Weekdays */

function Weekdays({ data }) {
  const w = data.model.weekday;
  const top = Math.max(...WEEK.map((k) => w[k] || 0), 1);
  const busiest = WEEK.reduce((a, k) => ((w[k] || 0) > (w[a] || 0) ? k : a), 'Mon');
  const [day, setDay] = useState(busiest);
  const v = w[day];
  const base = 100;
  const diff = v == null ? 0 : Math.round((v - 1) * 100);
  const meaning = v == null ? 'There is not enough history for this day yet.'
    : day === 'Mon' ? 'Monday is the starting point. Every other day is measured against it, so it is always 1.00.'
      : diff > 0 ? `${FULL[day]} sells about ${diff}% more than a Monday. If a Monday sells ${base} units, expect about ${Math.round(base * v)} on a ${FULL[day]}. Have enough stock on the shelf going into it.`
        : diff < 0 ? `${FULL[day]} sells about ${Math.abs(diff)}% less than a Monday. If a Monday sells ${base} units, expect about ${Math.round(base * v)} on a ${FULL[day]}. A good day to let stock run down a little.`
          : `${FULL[day]} sells about the same as a Monday.`;
  return (
    <section className="rise bg-white rounded-[26px] p-5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">What it learned from your sales</p>
      <h2 className="text-lg font-bold text-ink-900">Which days sell more</h2>
      <p className="text-sm text-ink-500">Tap a day to see what its number means.</p>

      <div className="mt-4 grid grid-cols-7 gap-2 sm:gap-3 items-end">
        {WEEK.map((k) => {
          const x = w[k]; const on = k === day;
          return (
            <button key={k} type="button" onClick={() => setDay(k)} aria-pressed={on}
                    className={`flex flex-col items-center gap-1.5 rounded-[18px] px-1 py-2 transition-colors ${on ? 'bg-iris-50' : 'hover:bg-iris-50/60'}`}>
              <span className="text-xs font-bold tabular-nums text-ink-900">{x == null ? '-' : x.toFixed(2)}</span>
              <div className="w-full max-w-[3.25rem] rounded-[14px] bg-ink-100 flex items-end overflow-hidden" style={{ height: 96 }}>
                <div className={`w-full rounded-[14px] transition-colors ${on ? 'bg-iris-700' : 'bg-iris-300'}`} style={{ height: `${((x || 0) / top) * 100}%` }} />
              </div>
              <span className={`text-xs ${on ? 'font-bold text-iris-700' : 'text-ink-500'}`}>{k}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-[20px] bg-iris-50 px-4 py-3">
        <p className="text-sm font-bold text-ink-900">{FULL[day]}{v != null ? `: ${v.toFixed(2)}` : ''}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-600">{meaning}</p>
      </div>
      <p className="mt-3 text-xs text-ink-500">
        The pattern is shared by all products, and is learned from {data.history_days} days of your sales. A festival lifts the fortnight before it, estimated roughly while there is only one festival in the history.
      </p>
    </section>
  );
}

export default AccuracyBoard;
