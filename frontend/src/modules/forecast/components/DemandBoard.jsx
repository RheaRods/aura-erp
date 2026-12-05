import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BookOpen, CalendarDays, CalendarRange, Flame, Lightbulb, Sparkles, TrendingDown } from 'lucide-react';
import { TabSwitch } from '@/components/ui/TabSwitch';
import { inr, num } from '@/components/charts/Charts';
import { inputClass } from '@/modules/procurement/components/ui';
import { DemandChart, Sparkline, buildPoints } from './DemandChart';
import { MoveChip } from './ForecastUi';
import { ExpiryCard } from './ExpiryCard';

/*
 * The top of the Demand Forecast page: what is selling, where it is heading,
 * which rising products need stock, and which stock may expire unsold.
 *
 *   graph        one selector: whole shop, a category, or a product. Under it,
 *                a plain-words reading of the picture.
 *   rising now   the strongest riser in a dark card, with the rest listed.
 *   falling      the products losing ground.
 *   what to order  one card per rising product with its priority and quantity.
 *
 * Nothing here orders anything. Quantities come from the same suggestions as
 * the Reorder tab, where they are approved, edited or removed.
 */
const PRIORITY = {
  high: ['High priority', 'bg-rose-50 text-rose-700 border-rose-200'],
  medium: ['Medium priority', 'bg-amber-50 text-amber-700 border-amber-200'],
  low: ['Low priority', 'bg-iris-50 text-iris-700 border-iris-200'],
};
const RANK = { high: 0, medium: 1, low: 2 };
const DAYS = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

const pctText = (x) => `${Math.abs(Math.round(x * 100))}%`;
const sum = (rows) => rows.reduce((s, r) => s + (r.value || 0), 0);

function trendValues(series, n = 28) {
  const a = series?.actual || [];
  const v = a.map((p) => p.trend).filter((x) => x != null);
  return v.slice(-n);
}

// `stockCards` adds the row of rising-product cards (priority and quantity) under
// the graph. It is off: the same suggestions are approved in the Reorder tab.
export function DemandBoard({ data, stockCards = false }) {
  const [scope, setScope] = useState('overall');
  const [category, setCategory] = useState(Object.keys(data.series.category)[0] || '');
  const [product, setProduct] = useState(String(data.reorder[0]?.product_id ?? ''));

  const names = useMemo(() => Object.fromEntries(data.reorder.map((r) => [String(r.product_id), r])), [data.reorder]);
  const sugg = useMemo(() => Object.fromEntries(data.suggestions.map((s) => [s.product_id, s])), [data.suggestions]);

  const sel = scope === 'overall' ? data.series.overall
    : scope === 'category' ? data.series.category[category] : data.series.product[product];
  const label = scope === 'overall' ? 'The whole shop' : scope === 'category' ? category : names[product]?.product_name;

  const rising = data.movers.filter((m) => m.direction === 'rising');
  const falling = data.movers.filter((m) => m.direction === 'falling').slice().reverse();
  const unclear = data.movers.filter((m) => m.direction === 'unclear').length;
  const pick = (id) => { setScope('product'); setProduct(String(id)); };

  return (
    <div className="mb-6 space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 min-w-0">
          <GraphPanel
            data={data} sel={sel} label={label} scope={scope} setScope={setScope}
            category={category} setCategory={setCategory} product={product} setProduct={setProduct}
          />
        </div>
        <div className="lg:col-span-4 min-w-0 flex flex-col gap-4">
          <RisingHero data={data} rising={rising} sugg={sugg} names={names} onPick={pick} />
          <FallingCard falling={falling} unclear={unclear} onPick={pick} />
          <ExpiryCard rows={data.wastage} />
        </div>
      </div>
      {stockCards && <RisingOrders data={data} rising={rising} sugg={sugg} names={names} onPick={pick} />}
    </div>
  );
}

/* -------------------------------------------------------------------- Graph */

function GraphPanel({ data, sel, label, scope, setScope, category, setCategory, product, setProduct }) {
  const [hover, setHover] = useState(null);
  const [pinned, setPinned] = useState(null);
  // A new selection is a new graph: forget the day that was pinned on the old one.
  useEffect(() => { setPinned(null); setHover(null); }, [scope, category, product]);
  const money = sel?.measure === 'money';
  const fmt = (v) => (money ? inr(v) : `${num(Math.round(v))} units`);
  const a = sel?.actual || [];
  const last = sum(a.slice(-14));
  const prev = sum(a.slice(-28, -14));
  const next = sum(sel?.forecast || []);
  const v = sel?.verdict;
  const change = v?.change;
  const up = change != null && change > 0;

  return (
    <section className="rise bg-white rounded-[26px] p-5 h-full">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Demand</p>
          <h2 className="text-xl font-bold text-ink-900 leading-tight truncate">{label}</h2>
          <p className="text-sm text-ink-500">{money ? 'Sales in rupees' : 'Units sold'} per day</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TabSwitch
            tone="light" label="What to show" value={scope} onChange={setScope}
            tabs={[{ value: 'overall', label: 'Overall' }, { value: 'category', label: 'Category' }, { value: 'product', label: 'Product' }]}
          />
          {scope === 'category' && (
            <select className={`${inputClass} !w-auto`} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
              {Object.keys(data.series.category).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          {scope === 'product' && (
            <select className={`${inputClass} !w-auto max-w-[14rem]`} value={product} onChange={(e) => setProduct(e.target.value)} aria-label="Product">
              {data.reorder.map((r) => <option key={r.product_id} value={r.product_id}>{r.product_name}</option>)}
            </select>
          )}
        </div>
      </header>

      {sel && (
        <>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-[20px] bg-ink-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Change</p>
              <p className="mt-0.5 flex items-center gap-1.5">
                <span className={`font-bold tabular-nums ${change == null ? 'text-base text-ink-500' : `text-2xl ${up ? 'text-emerald-700' : 'text-rose-700'}`}`}>
                  {change == null ? 'Too early' : `${up ? '+' : '−'}${pctText(change)}`}
                </span>
                {change != null && (up ? <ArrowUpRight className="w-5 h-5 text-emerald-700" /> : <ArrowDownRight className="w-5 h-5 text-rose-700" />)}
              </p>
              <div className="mt-1"><MoveChip direction={v?.direction} /></div>
            </div>
            <Mini label="Last 14 days" value={fmt(last)} />
            <Mini label="14 days before" value={fmt(prev)} />
            <div className="rounded-[20px] px-4 py-3 text-white bg-gradient-to-br from-iris-600 to-iris-800">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-iris-200">Next {sel.forecast.length} days</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{fmt(next)}</p>
              <p className="text-xs text-iris-200">forecast</p>
            </div>
          </div>

          <div className="mt-4"><DemandChart actual={sel.actual} forecast={sel.forecast} measure={sel.measure} height={270}
                                       pinned={pinned} onHover={setHover} onPick={setPinned} /></div>

          <Reading data={data} sel={sel} fmt={fmt} last={last} prev={prev} next={next}
                   focus={hover ?? pinned} pinned={pinned != null} onClear={() => setPinned(null)} />
        </>
      )}
    </section>
  );
}

function Mini({ label, value }) {
  return (
    <div className="rounded-[20px] bg-ink-50 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</p>
      <p className="mt-0.5 text-xl font-bold tabular-nums text-ink-900">{value}</p>
    </div>
  );
}

/** The graph in plain words, with one worked example from the shop's own numbers. */
function Reading({ data, sel, fmt, last, prev, next, focus, pinned, onClear }) {
  const v = sel.verdict;
  const pts = useMemo(() => buildPoints(sel.actual, sel.forecast), [sel]);
  if (focus != null && pts[focus]) {
    return <DayReading data={data} pts={pts} i={focus} fmt={fmt} nActual={sel.actual.length} pinned={pinned} onClear={onClear} />;
  }
  const week = Object.entries(data.model?.weekday || {}).filter(([, m]) => m != null);
  let example = null;
  if (week.length >= 2) {
    const hi = week.reduce((a, b) => (b[1] > a[1] ? b : a));
    const lo = week.reduce((a, b) => (b[1] < a[1] ? b : a));
    example = `${DAYS[hi[0]]} usually sells about ${pctText(hi[1] / lo[1] - 1)} more than ${DAYS[lo[0]]}. That is why the bars climb at the weekend: it is the weekly rhythm, not growth.`;
  }
  const dir = next > last * 1.05 ? 'above' : next < last * 0.95 ? 'below' : 'about the same as';
  const gap = last > 0 ? Math.abs(next / last - 1) : 0;
  const expect = `The next ${sel.forecast.length} days are forecast at ${fmt(next)}, ${dir === 'about the same as' ? dir : `${pctText(gap)} ${dir}`} the last 14 days.`;
  const reason = v?.reason ? `${v.reason.charAt(0).toUpperCase()}${v.reason.slice(1)}.` : 'There is not enough history to call a direction.';
  const items = [
    { Icon: BookOpen, title: 'How to read it',
      text: 'Each light bar is one day. The purple line is the 7-day average, which smooths out the weekly ups and downs so you can see the direction. The dotted part is the forecast.' },
    { Icon: Sparkles, title: 'What it says',
      text: `${reason} The last 14 days came to ${fmt(last)}, against ${fmt(prev)} in the 14 before.` },
    { Icon: CalendarRange, title: 'What to expect', text: expect },
    { Icon: Lightbulb, title: 'An example', text: example || 'Compare a weekend with a weekday: the weekend bars are normally taller.' },
  ];
  return (
    <div className="mt-4 rounded-[22px] bg-iris-50 p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-iris-700 mb-3">
        Reading this graph <span className="font-medium normal-case tracking-normal text-ink-500">· point at any day to read it, click to keep it</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(({ Icon, title, text }) => (
          <div key={title} className="flex gap-3">
            <span className="shrink-0 w-8 h-8 rounded-full bg-white text-iris-600 grid place-items-center"><Icon className="w-4 h-4" /></span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink-900">{title}</p>
              <p className="text-[13px] leading-relaxed text-ink-600">{text}</p>
            </div>
          </div>
        ))}
      </div>
      {(v?.festival_in_window || data.series.overall.verdict?.festival_in_window) && (
        <p className="mt-3 text-xs text-ink-500">
          The fortnights compared include Diwali, so part of any rise or fall is the festival itself and may not last.
        </p>
      )}
    </div>
  );
}

const FULL = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
const FESTIVAL = new Date('2026-11-08T00:00:00');

/** One day of the graph, read in plain words. */
function DayReading({ data, pts, i, fmt, nActual, pinned, onClear }) {
  const p = pts[i];
  const when = new Date(`${p.d}T00:00:00`);
  const key = when.toLocaleDateString('en-US', { weekday: 'short' });
  const dayName = FULL[key] || key;
  const pretty = when.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const shown = pts.filter((x) => !x.future);
  const typical = shown.reduce((s, x) => s + x.value, 0) / Math.max(shown.length, 1);

  // How much a normal weekday runs above or below an average day.
  const mult = Object.values(data.model?.weekday || {}).filter((m) => m != null);
  const mean = mult.length ? mult.reduce((s, m) => s + m, 0) / mult.length : null;
  const usual = mean && data.model.weekday[key] != null ? data.model.weekday[key] / mean - 1 : null;

  let normal;
  if (p.avg != null && usual != null) {
    const gap = p.value / p.avg - 1;
    const rel = gap - usual;
    const usualWords = Math.abs(usual) < 0.04 ? `${dayName}s are normally an average day`
      : `${dayName}s normally run about ${pctText(usual)} ${usual > 0 ? 'above' : 'below'} an average day`;
    const verdict = Math.abs(rel) < 0.1 ? (p.future ? 'The forecast follows that pattern.' : 'This one was in line with that.')
      : rel > 0 ? (p.future ? 'The forecast expects a stronger day than usual.' : 'This one was stronger than usual.')
        : (p.future ? 'The forecast expects a quieter day than usual.' : 'This one was quieter than usual.');
    normal = `${usualWords}. ${verdict}`;
  } else {
    normal = 'There are too few days before this one to say what is usual.';
  }

  const vs = typical > 0 ? p.value / typical - 1 : 0;
  const place = Math.abs(vs) < 0.03
    ? `About the same as the average day of the last ${nActual} days (${fmt(typical)}).`
    : `${pctText(vs)} ${vs > 0 ? 'above' : 'below'} the average day of the last ${nActual} days (${fmt(typical)}).`;
  const days = Math.round((when - FESTIVAL) / 86400000);
  const festive = days >= -14 && days <= 5
    ? ' This day falls in the Diwali run-up or the quiet after it, so the festival moves it.' : '';

  const items = [
    { Icon: CalendarDays, title: p.future ? 'Forecast for the day' : 'That day',
      text: p.future ? `About ${fmt(p.value)} is expected to sell.` : `The shop sold ${fmt(p.value)}.` },
    { Icon: Sparkles, title: '7-day average',
      text: p.avg == null ? 'Too few days before this one to average.'
        : `${p.future ? 'Expected on' : 'On'} an average day in the week up to this one: ${fmt(p.avg)}.` },
    { Icon: BookOpen, title: 'Is that normal?', text: normal },
    { Icon: Lightbulb, title: 'Compared with the period', text: place + festive },
  ];
  return (
    <div className="mt-4 rounded-[22px] bg-iris-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p className="text-xs font-bold uppercase tracking-wide text-iris-700">
          {dayName}, {pretty}{p.future ? ' · forecast' : ''}
        </p>
        {pinned ? (
          <button type="button" onClick={onClear}
                  className="text-xs font-semibold text-iris-700 bg-white rounded-full px-3 py-1 hover:bg-iris-100">
            Back to the whole graph
          </button>
        ) : <span className="text-xs text-ink-500">Click the day to keep this reading</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(({ Icon, title, text }) => (
          <div key={title} className="flex gap-3">
            <span className="shrink-0 w-8 h-8 rounded-full bg-white text-iris-600 grid place-items-center"><Icon className="w-4 h-4" /></span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink-900">{title}</p>
              <p className="text-[13px] leading-relaxed text-ink-600">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Rising */

function info(m, sugg, names) {
  const card = names[String(m.product_id)];
  const sg = sugg[m.product_id];
  return {
    id: m.product_id, name: m.product_name || card?.product_name, category: card?.category,
    stock: card?.stock ?? sg?.stock ?? 0, days: card?.days_left ?? null,
    priority: sg?.priority || 'low', qty: sg?.order_now || 0, later: card?.order_up_to ?? 0, change: m.change,
  };
}

function cover(i) {
  if (i.stock <= 0) return 'Out of stock';
  return i.days == null ? 'Stock covers 30+ days' : `Stock covers about ${Math.max(1, Math.round(i.days))} days`;
}

function RisingHero({ data, rising, sugg, names, onPick }) {
  const top = rising[0] && info(rising[0], sugg, names);
  const others = rising.slice(1, 4).map((m) => info(m, sugg, names));
  return (
    <section className="rise rounded-[26px] p-5 text-white bg-ink-900 relative overflow-hidden">
      <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-iris-600/30 blur-2xl" aria-hidden="true" />
      <p className="relative flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-iris-300">
        <Flame className="w-4 h-4" /> Rising now
      </p>
      {!top ? (
        <p className="relative mt-3 text-sm text-ink-300">No product is clearly rising right now. When one does, it appears here with a suggested quantity.</p>
      ) : (
        <>
          <button type="button" onClick={() => onPick(top.id)} className="relative mt-2 block text-left w-full">
            <h3 className="text-lg font-bold leading-snug">{top.name}</h3>
            <p className="text-xs text-ink-300">{top.category}</p>
          </button>
          <div className="relative mt-2 flex items-end justify-between gap-3">
            <div>
              <p className="text-4xl font-bold tabular-nums text-emerald-300">+{pctText(top.change)}</p>
              <p className="text-xs text-ink-300">more than in the 14 days before</p>
            </div>
            <div className="w-28 pb-1"><Sparkline values={trendValues(data.series.product[String(top.id)])} stroke="#b3a9fb" fill /></div>
          </div>
          <div className="relative mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-[16px] bg-white/10 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-ink-300">Available</p>
              <p className="text-lg font-bold tabular-nums">{top.stock}</p>
            </div>
            <div className="rounded-[16px] bg-white/10 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-ink-300">Suggested</p>
              <p className="text-lg font-bold tabular-nums">{top.qty > 0 ? `${top.qty} u` : 'None yet'}</p>
            </div>
          </div>
          <p className="relative mt-2 text-xs text-ink-300">{PRIORITY[top.priority][0]} · {cover(top)}{top.qty === 0 && top.later > 0 ? `. Order about ${top.later} u once it runs low.` : ''}</p>
        </>
      )}
      {others.length > 0 && (
        <ul className="relative mt-4 border-t border-white/10 pt-2">
          {others.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onPick(o.id)}
                      className="w-full flex items-center justify-between gap-3 px-2 py-2 rounded-[14px] hover:bg-white/10 text-left">
                <span className="text-sm font-semibold truncate">{o.name}</span>
                <span className="text-sm font-bold tabular-nums text-emerald-300">+{pctText(o.change)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FallingCard({ falling, unclear, onPick }) {
  return (
    <section className="rise bg-white rounded-[26px] p-5">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-500">
        <TrendingDown className="w-4 h-4 text-rose-600" /> Falling
      </p>
      {falling.length === 0 ? (
        <p className="mt-2 text-sm text-ink-500">No product is clearly falling.</p>
      ) : (
        <ul className="mt-2">
          {falling.slice(0, 3).map((m) => (
            <li key={m.product_id}>
              <button type="button" onClick={() => onPick(m.product_id)}
                      className="w-full flex items-center justify-between gap-3 px-2 py-2 rounded-[14px] hover:bg-iris-50 text-left">
                <span className="text-sm font-semibold text-ink-900 truncate">{m.product_name}</span>
                <span className="text-xs font-bold tabular-nums px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">−{pctText(m.change)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {unclear > 0 && (
        <p className="mt-2 text-xs text-ink-500">{unclear} more moved noticeably but sell too few units to tell a trend from chance.</p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ What to order */

function RisingOrders({ data, rising, sugg, names, onPick }) {
  const seen = new Set();
  const rows = [];
  rising.forEach((m) => { seen.add(m.product_id); rows.push(info(m, sugg, names)); });
  data.suggestions.filter((s) => s.kind === 'forecast').forEach((s) => {
    if (seen.has(s.product_id)) return;
    rows.push({ ...info({ product_id: s.product_id, product_name: s.product_name, change: null }, sugg, names), change: null });
  });
  rows.sort((a, b) => RANK[a.priority] - RANK[b.priority] || (b.change ?? 0) - (a.change ?? 0));
  const shown = rows.slice(0, 8);
  if (shown.length === 0) return null;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-2 px-1 mb-3">
        <div>
          <h2 className="text-lg font-bold text-ink-900">Rising products: how much to stock</h2>
          <p className="text-sm text-ink-500">High priority means stock is short for the demand. Approve or change these in the Reorder tab below.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map((r) => (
          <button key={r.id} type="button" onClick={() => onPick(r.id)}
                  className="rise text-left bg-white rounded-[24px] p-4 flex flex-col gap-3 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-ink-900 text-sm leading-snug">{r.name}</p>
                <p className="text-xs text-ink-500">{r.category}</p>
              </div>
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${PRIORITY[r.priority][1]}`}>{PRIORITY[r.priority][0]}</span>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Suggested</p>
                <p className={`text-2xl font-bold tabular-nums ${r.qty > 0 ? 'text-iris-700' : 'text-ink-400'}`}>{r.qty > 0 ? `${r.qty} u` : 'None yet'}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Available</p>
                <p className="text-lg font-bold tabular-nums text-ink-900">{r.stock}</p>
              </div>
            </div>
            <p className="text-xs text-ink-500 flex items-center justify-between gap-2">
              <span>{cover(r)}{r.qty === 0 && r.later > 0 ? ` · about ${r.later} u once low` : ''}</span>
              {r.change != null && <span className="font-bold text-emerald-700 tabular-nums">+{pctText(r.change)}</span>}
            </p>
          </button>
        ))}
      </div>
    </section>
  );
}

export default DemandBoard;
