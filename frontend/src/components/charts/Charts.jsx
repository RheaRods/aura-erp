import React, { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Small SVG chart pieces for the AURA ERP. No chart library: these draw plain
 * SVG, so nothing new is added to package.json.
 *
 * Design rules followed here:
 *   - one colour per chart (blue), because every chart shows a SINGLE series.
 *     Colour is never used to repeat a value the bar length already shows.
 *   - thin marks, hairline grid, plenty of space.
 *   - numbers and labels wear text colours (slate), never the series colour.
 *   - the end of a bar away from the baseline is rounded 4px; the baseline end is square.
 *   - hover gives a tooltip, so no chart needs a number printed on every point.
 */

const ACCENT = '#5546e0';        // iris-600, the AURA accent
const GRID = '#eeecf8';          // ink-100, recessive
const AXIS_TEXT = '#68668a';     // ink-500
const TRACK = '#eeecf8';         // ink-100, the empty part of a bar

/** Full rupee amount, e.g. ₹1,23,456 */
export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

/** Short rupee amount for axis ticks, e.g. ₹7.7L, ₹1.2Cr */
export const inrShort = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e7) return '₹' + (v / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr';
  if (Math.abs(v) >= 1e5) return '₹' + (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L';
  if (Math.abs(v) >= 1e3) return '₹' + (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return '₹' + Math.round(v);
};

export const num = (n) => (Number(n) || 0).toLocaleString('en-IN');

const shortDate = (iso) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Measures the container so the SVG is drawn at real pixel size (text stays crisp). */
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const el = ref.current;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Bar growing to the RIGHT: far end rounded, baseline end square. */
function pathRight(x, y, w, h, r = 4) {
  const rr = Math.max(0, Math.min(r, w, h / 2));
  if (w <= 0) return '';
  return `M${x},${y} H${x + w - rr} A${rr},${rr} 0 0 1 ${x + w},${y + rr} V${y + h - rr} A${rr},${rr} 0 0 1 ${x + w - rr},${y + h} H${x} Z`;
}

/** Bar growing UP: top corners rounded, baseline end square. */
function pathUp(x, y, w, h, r = 4) {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  if (h <= 0) return '';
  return `M${x},${y + h} V${y + rr} A${rr},${rr} 0 0 1 ${x + rr},${y} H${x + w - rr} A${rr},${rr} 0 0 1 ${x + w},${y + rr} V${y + h} Z`;
}

/** A floating tooltip. Positioned over the chart, never outside it. */
function Tip({ x, y, width, children }) {
  const left = Math.min(Math.max(x, 8), Math.max(8, width - 160));
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-[14px] bg-ink-900 px-3 py-2 text-xs text-white shadow-[0_10px_30px_rgba(40,34,110,0.28)]"
      style={{ left, top: Math.max(0, y - 8), transform: 'translateY(-100%)', minWidth: 110 }}
    >
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * StatTile - a headline number. One number is not a chart, so it is not drawn
 * as a one-bar bar chart; it is simply typed large, with its change beside it.
 * ------------------------------------------------------------------------- */
export function StatTile({ label, value, previous, format = num, hint }) {
  const now = Number(value) || 0;
  const was = Number(previous);
  const hasPrev = Number.isFinite(was) && was > 0;
  const pct = hasPrev ? ((now - was) / was) * 100 : null;
  const up = pct !== null && pct >= 0;

  return (
    <div className="rise bg-white p-5 rounded-3xl border border-white bg-gradient-to-b from-white to-[#f7f6fe] shadow-[0_1px_2px_rgba(40,34,110,0.06)]">
      <span className="text-sm font-semibold text-ink-700">{label}</span>
      <p className="text-[1.75rem] leading-tight font-bold tracking-tight text-ink-900 mt-1 tabular-nums">{format(now)}</p>
      {pct !== null ? (
        <p className="text-xs mt-1.5">
          <span className={up ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
            {up ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}%
          </span>
          <span className="text-ink-500"> vs previous period</span>
        </p>
      ) : (
        <p className="text-xs mt-1.5 text-ink-400">{hint || 'no earlier period to compare'}</p>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * AreaTrend - one series over time. Line + soft fill, hairline grid,
 * crosshair and tooltip on hover. Labels only at the ends and the peak.
 * ------------------------------------------------------------------------- */
export function AreaTrend({ data, xKey = 'date', yKey = 'revenue', format = inr, tickFormat = inrShort, height = 260 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { top: 16, right: 16, bottom: 28, left: 56 };

  const onMove = useCallback((e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const plotW = box.width - pad.left - pad.right;
    if (plotW <= 0 || data.length === 0) return;
    const rel = e.clientX - box.left - pad.left;
    const step = data.length > 1 ? plotW / (data.length - 1) : plotW;
    const i = Math.max(0, Math.min(data.length - 1, Math.round(rel / step)));
    setHover(i);
  }, [data.length, pad.left, pad.right]);

  if (!data || data.length === 0) return <p className="text-sm text-ink-500 py-8 text-center">No sales in this period.</p>;

  const h = height;
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = h - pad.top - pad.bottom;
  const values = data.map((d) => Number(d[yKey]) || 0);
  const max = Math.max(...values, 1);
  const step = data.length > 1 ? plotW / (data.length - 1) : plotW;
  const xOf = (i) => pad.left + i * step;
  const yOf = (v) => pad.top + plotH - (v / max) * plotH;

  const line = values.map((v, i) => `${i ? 'L' : 'M'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
  const area = `${line} L${xOf(values.length - 1).toFixed(1)},${pad.top + plotH} L${pad.left},${pad.top + plotH} Z`;
  const ticks = [0, 0.5, 1].map((f) => ({ v: max * f, y: yOf(max * f) }));
  const peak = values.indexOf(Math.max(...values));

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 && (
        <svg width={width} height={h} role="img" aria-label="Sales over time"
             onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          <defs>
            <linearGradient id="auraArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={ACCENT} stopOpacity="0.22" />
              <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={pad.left} x2={width - pad.right} y1={t.y} y2={t.y} stroke={GRID} strokeWidth="1" />
              <text x={pad.left - 8} y={t.y + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{tickFormat(t.v)}</text>
            </g>
          ))}

          <path d={area} fill="url(#auraArea)" />
          <path d={line} fill="none" stroke={ACCENT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

          {/* only the peak is labelled directly, never every point */}
          {data.length > 2 && (
            <circle cx={xOf(peak)} cy={yOf(values[peak])} r="4" fill={ACCENT} stroke="#fff" strokeWidth="2" />
          )}

          {hover !== null && (
            <g>
              <line x1={xOf(hover)} x2={xOf(hover)} y1={pad.top} y2={pad.top + plotH} stroke={ACCENT} strokeWidth="1" strokeDasharray="3 3" />
              <circle cx={xOf(hover)} cy={yOf(values[hover])} r="5" fill={ACCENT} stroke="#fff" strokeWidth="2" />
            </g>
          )}

          <text x={pad.left} y={h - 8} fontSize="11" fill={AXIS_TEXT}>{shortDate(data[0][xKey])}</text>
          <text x={width - pad.right} y={h - 8} fontSize="11" fill={AXIS_TEXT} textAnchor="end">
            {shortDate(data[data.length - 1][xKey])}
          </text>
        </svg>
      )}

      {hover !== null && (
        <Tip x={xOf(hover) - 55} y={yOf(values[hover])} width={width}>
          <div className="font-semibold">{shortDate(data[hover][xKey])}</div>
          <div className="tabular-nums">{format(values[hover])}</div>
          <div className="text-ink-300 tabular-nums">
            {num(data[hover].units)} units · {num(data[hover].orders)} orders
          </div>
        </Tip>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * BarList - ranked horizontal bars, largest first. The right form for
 * part-to-whole when the reader needs to compare and rank the parts.
 * A pie would make close values impossible to tell apart.
 * ------------------------------------------------------------------------- */
export function BarList({ items, labelKey = 'name', valueKey = 'revenue', format = inr, sub }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!items || items.length === 0) return <p className="text-sm text-ink-500 py-6 text-center">Nothing to show.</p>;
  const max = Math.max(...items.map((i) => Number(i[valueKey]) || 0), 1);

  return (
    <ul ref={ref} className="space-y-2.5">
      {items.map((it, i) => {
        const v = Number(it[valueKey]) || 0;
        const barW = width > 0 ? Math.max(2, (v / max) * width) : 0;
        return (
          <li key={it.product_id ?? it[labelKey] ?? i}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <div className="flex items-baseline justify-between gap-3 mb-1">
              <span className="text-sm text-ink-700 truncate min-w-0">{it[labelKey]}</span>
              <span className="text-sm font-semibold text-ink-900 tabular-nums flex-shrink-0">{format(v)}</span>
            </div>
            {width > 0 && (
              <svg width={width} height="10" role="img" aria-label={`${it[labelKey]}: ${format(v)}`}>
                <rect x="0" y="1" width={width} height="8" rx="4" fill={TRACK} />
                <path d={pathRight(0, 1, barW, 8)} fill={ACCENT}
                      opacity={hover === null || hover === i ? 1 : 0.45}
                      style={{ transition: 'opacity .15s' }} />
              </svg>
            )}
            {sub && <p className="text-xs text-ink-500 mt-0.5">{sub(it)}</p>}
          </li>
        );
      })}
    </ul>
  );
}

/* ----------------------------------------------------------------------------
 * ColumnChart - one value per named category (weekday pattern).
 * ------------------------------------------------------------------------- */
export function ColumnChart({ data, labelKey = 'day', valueKey = 'revenue', format = inr, height = 180 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (!data || data.length === 0) return null;

  const pad = { top: 12, bottom: 24 };
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(...data.map((d) => Number(d[valueKey]) || 0), 1);
  const slot = width / data.length;
  const barW = Math.min(44, slot * 0.55);

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Sales by day of the week">
          <line x1="0" x2={width} y1={pad.top + plotH} y2={pad.top + plotH} stroke={GRID} strokeWidth="1" />
          {data.map((d, i) => {
            const v = Number(d[valueKey]) || 0;
            const bh = (v / max) * plotH;
            const x = i * slot + (slot - barW) / 2;
            return (
              <g key={d[labelKey]} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                {/* invisible full-height target, so hovering is easy */}
                <rect x={i * slot} y={pad.top} width={slot} height={plotH} fill="transparent" />
                <path d={pathUp(x, pad.top + plotH - bh, barW, bh)} fill={ACCENT}
                      opacity={hover === null || hover === i ? 1 : 0.45} style={{ transition: 'opacity .15s' }} />
                <text x={i * slot + slot / 2} y={height - 7} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>
                  {d[labelKey]}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && (
        <Tip x={hover * slot + slot / 2 - 55} y={pad.top + plotH - (Number(data[hover][valueKey]) / max) * plotH} width={width}>
          <div className="font-semibold">{data[hover][labelKey]}</div>
          <div className="tabular-nums">{format(data[hover][valueKey])}</div>
          <div className="text-ink-300 tabular-nums">{num(data[hover].orders)} orders</div>
        </Tip>
      )}
    </div>
  );
}