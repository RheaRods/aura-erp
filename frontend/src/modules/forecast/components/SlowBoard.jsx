import React, { useMemo, useState } from 'react';
import { PackageSearch, Snail } from 'lucide-react';
import { TabSwitch } from '@/components/ui/TabSwitch';

/*
 * Slow movers.
 *
 *   bar graph   how long each slow product's stock will last, or how fast it
 *               sells, one capsule per product.
 *   donut       how the whole shelf splits: fast, steady and slow, and how
 *               much of the stock sits in the slow ones.
 *   table       the detail behind both.
 *
 * "Slow" is judged against the product's own shelf: the bottom quarter of its
 * category by daily units over the last four weeks. "Fast" is the top quarter.
 */
const COVER_WORRY = 30;
const FAST = '#5546e0';
const STEADY = '#d3cdff';
const SLOW = '#1a1c2f';

function meaning(r) {
  if (r.worry) return ['Too much stock', 'bg-amber-50 text-amber-700 border-amber-200'];
  if (r.cover_days != null && r.cover_days <= 7) return ['Running low: reorder', 'bg-rose-50 text-rose-700 border-rose-200'];
  return ['Stock is not piling up', 'bg-ink-100 text-ink-600 border-ink-200'];
}

export function SlowBoard({ data }) {
  const rows = data.slow.products;
  const shares = data.slow.shares;
  if (rows.length === 0) {
    return (
      <section className="rise bg-white rounded-[26px] p-8 text-center">
        <Snail className="w-8 h-8 mx-auto text-iris-500" />
        <h2 className="mt-2 text-lg font-bold text-ink-900">No slow movers</h2>
        <p className="text-sm text-ink-500">Every product is keeping pace with its shelf.</p>
      </section>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        <div className={`${shares ? 'lg:col-span-8' : 'lg:col-span-12'} min-w-0`}><SlowBars rows={rows} /></div>
        {shares && <div className="lg:col-span-4 min-w-0"><ShelfDonut shares={shares} /></div>}
      </div>
      <SlowTable rows={rows} />
    </div>
  );
}

/* --------------------------------------------------------------------- Bars */

function SlowBars({ rows }) {
  const [metric, setMetric] = useState('cover');
  const [hot, setHot] = useState(null);
  const list = useMemo(() => {
    const val = (r) => (metric === 'cover' ? (r.cover_days == null ? 0 : r.cover_days) : Number(r.velocity));
    return rows.slice().sort((a, b) => val(b) - val(a)).map((r) => ({ ...r, v: val(r) }));
  }, [rows, metric]);
  const max = Math.max(...list.map((r) => r.v), metric === 'cover' ? COVER_WORRY * 1.2 : 1);
  const fmt = (v) => (metric === 'cover' ? `${Math.round(v)} days` : `${v.toFixed(1)} a day`);

  return (
    <section className="rise bg-white rounded-[26px] p-5 h-full">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Slow movers</p>
          <h2 className="text-xl font-bold text-ink-900 leading-tight">
            {metric === 'cover' ? 'How long their stock will last' : 'How fast they sell'}
          </h2>
        </div>
        <TabSwitch tone="light" label="Measure" value={metric} onChange={setMetric}
                   tabs={[{ value: 'cover', label: 'Days of stock' }, { value: 'speed', label: 'Sold a day' }]} />
      </header>

      <ul className="mt-5 space-y-2.5">
        {list.map((r) => {
          const w = Math.max(3, (r.v / max) * 100);
          const hotRow = hot === r.product_id;
          const tone = r.worry ? 'bg-ink-900' : (r.cover_days != null && r.cover_days <= 7) ? 'bg-rose-500' : 'bg-iris-400';
          return (
            <li key={r.product_id} onMouseEnter={() => setHot(r.product_id)} onMouseLeave={() => setHot(null)}
                className="grid grid-cols-[minmax(0,10rem)_1fr] sm:grid-cols-[13rem_1fr] items-center gap-3">
              <span className="text-sm font-semibold text-ink-900 truncate" title={r.product_name}>{r.product_name}</span>
              <div className="relative h-7 rounded-full bg-ink-100">
                <div className={`h-7 rounded-full ${tone} transition-[width] duration-500 flex items-center justify-end`} style={{ width: `${w}%` }}>
                  {w >= 22 && <span className="pr-3 text-xs font-bold tabular-nums text-white">{fmt(r.v)}</span>}
                </div>
                {metric === 'cover' && (
                  <span className="absolute top-0 bottom-0 border-l-2 border-dashed border-iris-300" style={{ left: `${(COVER_WORRY / max) * 100}%` }} aria-hidden="true" />
                )}
                {w < 22 && (
                  <span className={`absolute top-1/2 -translate-y-1/2 text-xs font-bold tabular-nums ${hotRow ? 'text-ink-900' : 'text-ink-600'}`}
                        style={{ left: `calc(${w}% + 10px)` }}>{fmt(r.v)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <footer className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-600">
        <span className="inline-flex items-center gap-2"><i className="w-3 h-3 rounded-full bg-ink-900" />Too much stock</span>
        <span className="inline-flex items-center gap-2"><i className="w-3 h-3 rounded-full bg-iris-400" />Not piling up</span>
        <span className="inline-flex items-center gap-2"><i className="w-3 h-3 rounded-full bg-rose-500" />Running low</span>
        {metric === 'cover' && <span className="inline-flex items-center gap-2"><i className="w-4 border-t-2 border-dashed border-iris-300" />{COVER_WORRY} days</span>}
      </footer>
    </section>
  );
}

/* -------------------------------------------------------------------- Donut */

function ShelfDonut({ shares }) {
  const [hot, setHot] = useState(null);
  const parts = [
    { key: 'fast', label: 'Fast moving', n: shares.fast, color: FAST },
    { key: 'steady', label: 'Steady', n: shares.steady, color: STEADY },
    { key: 'slow', label: 'Slow moving', n: shares.slow, color: SLOW },
  ];
  const total = Math.max(shares.total, 1);
  const R = 62; const C = 2 * Math.PI * R; const GAP = 4;
  let acc = 0;
  const arcs = parts.map((p) => {
    const len = (p.n / total) * C;
    const a = { ...p, len: Math.max(0, len - (p.n > 0 ? GAP : 0)), off: -acc };
    acc += len;
    return a;
  });
  const focus = parts.find((p) => p.key === hot);

  return (
    <section className="rise bg-white rounded-[26px] p-5 h-full flex flex-col">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Your shelves</p>
      <h2 className="text-xl font-bold text-ink-900 leading-tight">Fast, steady and slow</h2>

      <div className="relative mx-auto my-4 w-44 h-44">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" role="img" aria-label="Share of products that are fast, steady and slow moving">
          <circle cx="80" cy="80" r={R} fill="none" stroke="#f4f3fc" strokeWidth="20" />
          {arcs.map((a) => (
            <circle key={a.key} cx="80" cy="80" r={R} fill="none" stroke={a.color} strokeWidth={hot === a.key ? 24 : 20}
                    strokeDasharray={`${a.len} ${C}`} strokeDashoffset={a.off} strokeLinecap="round"
                    style={{ transition: 'stroke-width .15s' }}
                    onMouseEnter={() => setHot(a.key)} onMouseLeave={() => setHot(null)} />
          ))}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center pointer-events-none">
          <div>
            <p className="text-3xl font-bold text-ink-900 tabular-nums">{focus ? `${Math.round((focus.n / total) * 100)}%` : shares.total}</p>
            <p className="text-xs text-ink-500">{focus ? focus.label.toLowerCase() : 'products'}</p>
          </div>
        </div>
      </div>

      <ul className="space-y-1.5">
        {parts.map((p) => (
          <li key={p.key} onMouseEnter={() => setHot(p.key)} onMouseLeave={() => setHot(null)}
              className="flex items-center justify-between gap-3 rounded-[14px] px-2.5 py-1.5 hover:bg-iris-50">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink-900">
              <i className="w-3 h-3 rounded-full" style={{ background: p.color }} />{p.label}
            </span>
            <span className="text-sm text-ink-600 tabular-nums">
              <b className="text-ink-900">{Math.round((p.n / total) * 100)}%</b> · {p.n} products
            </span>
          </li>
        ))}
      </ul>

      {shares.slow_units_pct != null && (
        <p className="mt-auto pt-3 text-xs text-ink-500 leading-relaxed">
          Slow movers hold about {Math.round(shares.slow_units_pct * 100)}% of the units on your shelves.
        </p>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------- Table */

function SlowTable({ rows }) {
  return (
    <section className="rise bg-white rounded-[26px] p-3 sm:p-5">
      <div className="flex items-center gap-2 px-2 pb-3">
        <span className="w-8 h-8 rounded-full bg-iris-50 text-iris-600 grid place-items-center"><PackageSearch className="w-4 h-4" /></span>
        <h2 className="text-lg font-bold text-ink-900">Slow movers</h2>
        <span className="ml-1 px-2 py-0.5 rounded-full bg-ink-100 text-xs font-semibold text-ink-600">{rows.length}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-separate border-spacing-y-2 min-w-[680px]">
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-ink-500">
              <th className="px-4 pb-1 font-semibold">Product</th>
              <th className="px-4 pb-1 font-semibold">Shelf</th>
              <th className="px-4 pb-1 font-semibold text-right">Sells a day</th>
              <th className="px-4 pb-1 font-semibold text-right">In stock</th>
              <th className="px-4 pb-1 font-semibold text-right">Days of stock</th>
              <th className="px-4 pb-1 font-semibold">What it means</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const [text, cls] = meaning(r);
              return (
                <tr key={r.product_id} className="bg-ink-50 hover:bg-iris-50 transition-colors">
                  <td className="px-4 py-3 rounded-l-[18px] font-bold text-ink-900">{r.product_name}</td>
                  <td className="px-4 py-3 text-ink-600">{r.category}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{Number(r.velocity).toFixed(1)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.stock}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-ink-900">{r.cover_days == null ? '-' : Math.round(r.cover_days)}</td>
                  <td className="px-4 py-3 rounded-r-[18px]">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}>{text}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default SlowBoard;
