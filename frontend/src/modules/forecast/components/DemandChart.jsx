import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { inr, inrShort, num } from '@/components/charts/Charts';
import { shortDay } from './ForecastUi';

/*
 * Demand over time, with the next fortnight drawn on.
 *
 *   soft bars      each day's sales. They swing with the weekday (weekends run
 *                  high), so they are kept light.
 *   solid curve    the 7-day average. One of each weekday sits in it, so the
 *                  weekly rhythm cancels and what is left is the direction.
 *   dashed curve   the same average carried into the forecast, over a shaded
 *                  strip so "what happened" and "what we expect" never blur.
 *
 * Days the shelf was empty are not in the data, so they never show up as a
 * fall in demand.
 */
const ACCENT = '#5546e0';
const BAR = '#e3dffb';
const BAR_HOT = '#b3a9fb';
const GRID = '#eeecf8';
const AXIS = '#68668a';
const SMOOTH = 7;

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    setW(Math.floor(ref.current.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Smooth curve through points (Catmull-Rom turned into cubic Beziers). */
export function curve(pts) {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Daily points (actual then forecast), each with its trailing 7-day average. */
export function buildPoints(actual = [], forecast = []) {
  const all = [
    ...actual.map((p) => ({ d: p.d, value: p.value, future: false })),
    ...forecast.map((p) => ({ d: p.d, value: p.value, future: true })),
  ];
  return all.map((p, i) => {
    const win = all.slice(Math.max(0, i - SMOOTH + 1), i + 1);
    const avg = win.length >= SMOOTH - 2 ? win.reduce((s, x) => s + x.value, 0) / win.length : null;
    return { ...p, avg };
  });
}

export function DemandChart({ actual = [], forecast = [], measure = 'units', height = 280, pinned = null, onHover, onPick }) {
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const fmt = measure === 'money' ? inr : (v) => `${num(Math.round(v * 10) / 10)}`;
  const tick = measure === 'money' ? inrShort : (v) => num(Math.round(v));
  const pad = { top: 18, right: 12, bottom: 28, left: 52 };

  const points = useMemo(() => buildPoints(actual, forecast), [actual, forecast]);

  useEffect(() => { if (onHover) onHover(hover); }, [hover]);

  const indexAt = useCallback((e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const plotW = box.width - pad.left - pad.right;
    if (plotW <= 0 || points.length === 0) return null;
    const step = plotW / points.length;
    return Math.max(0, Math.min(points.length - 1, Math.floor((e.clientX - box.left - pad.left) / step)));
  }, [points.length]);
  const onMove = useCallback((e) => setHover(indexAt(e)), [indexAt]);

  if (points.length === 0) {
    return <p className="text-sm text-ink-500 py-10 text-center">Nothing sold for this selection yet.</p>;
  }

  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(...points.map((p) => p.value), 1) * 1.1;
  const step = plotW / points.length;
  const barW = Math.max(2, Math.min(14, step * 0.62));
  const xOf = (i) => pad.left + step * (i + 0.5);
  const yOf = (v) => pad.top + plotH - (v / max) * plotH;
  const nA = actual.length;
  const base = pad.top + plotH;

  const line = (from, to) => points.slice(from, to + 1).map((p, k) => (p.avg == null ? null : [xOf(from + k), yOf(p.avg)])).filter(Boolean);
  const past = line(0, nA - 1);
  const ahead = line(Math.max(0, nA - 1), points.length - 1);
  const area = past.length > 1
    ? `${curve(past)} L${past[past.length - 1][0].toFixed(1)},${base} L${past[0][0].toFixed(1)},${base} Z` : '';
  const ticks = [0, 1 / 3, 2 / 3, 1].map((f) => ({ v: max * f, y: yOf(max * f) }));
  const h = hover != null ? points[hover] : null;
  const active = hover ?? pinned;
  const ap = active != null ? points[active] : null;
  const split = pad.left + step * nA;

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Demand over time with the forecast"
             onMouseMove={onMove} onMouseLeave={() => setHover(null)}
             onClick={(e) => { const i = indexAt(e); if (onPick && i != null) onPick(i === pinned ? null : i); }}
             style={{ cursor: onPick ? 'pointer' : 'default' }}>
          <defs>
            <linearGradient id={`a${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={ACCENT} stopOpacity="0.22" />
              <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
            </linearGradient>
            <pattern id={`h${uid}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="#f4f3fc" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#cfc9f7" strokeWidth="2" />
            </pattern>
          </defs>

          {ticks.map((t) => (
            <g key={t.y}>
              <line x1={pad.left} x2={width - pad.right} y1={t.y} y2={t.y} stroke={GRID} strokeWidth="1" strokeDasharray={t.v === 0 ? '0' : '3 4'} />
              <text x={pad.left - 10} y={t.y + 4} textAnchor="end" fontSize="11" fill={AXIS}>{tick(t.v)}</text>
            </g>
          ))}

          {forecast.length > 0 && (
            <g>
              <rect x={split} y={pad.top - 6} width={Math.max(0, width - pad.right - split)} height={plotH + 6}
                    rx="14" fill="#f7f6fe" />
              <text x={split + 10} y={pad.top + 8} fontSize="11" fontWeight="700" fill={ACCENT}>Next {forecast.length} days · forecast</text>
            </g>
          )}

          {points.map((p, i) => (
            <rect key={p.d} x={xOf(i) - barW / 2} y={yOf(p.value)} width={barW}
                  height={Math.max(1, base - yOf(p.value))} rx={Math.min(5, barW / 2)}
                  fill={p.future ? `url(#h${uid})` : (active === i ? BAR_HOT : BAR)} />
          ))}

          {area && <path d={area} fill={`url(#a${uid})`} />}
          {past.length > 1 && <path d={curve(past)} fill="none" stroke={ACCENT} strokeWidth="3" strokeLinecap="round" />}
          {ahead.length > 1 && (
            <path d={curve(ahead)} fill="none" stroke={ACCENT} strokeWidth="3" strokeDasharray="1 7" strokeLinecap="round" />
          )}

          {ap && (
            <g>
              <line x1={xOf(active)} x2={xOf(active)} y1={pad.top} y2={base} stroke={ACCENT} strokeOpacity="0.35" strokeWidth="1" />
              {ap.future && <rect x={xOf(active) - barW / 2} y={yOf(ap.value)} width={barW} height={Math.max(1, base - yOf(ap.value))} rx={Math.min(5, barW / 2)} fill={BAR_HOT} fillOpacity="0.7" />}
              {ap.avg != null && <circle cx={xOf(active)} cy={yOf(ap.avg)} r="6" fill={pinned === active ? ACCENT : '#fff'} stroke={ACCENT} strokeWidth="3" />}
            </g>
          )}

          <text x={pad.left} y={height - 8} fontSize="11" fill={AXIS}>{shortDay(points[0].d)}</text>
          <text x={width - pad.right} y={height - 8} fontSize="11" fill={AXIS} textAnchor="end">{shortDay(points[points.length - 1].d)}</text>
        </svg>
      )}

      {h && (
        <div
          className="pointer-events-none absolute z-10 rounded-[14px] bg-ink-900 text-white text-xs px-3 py-2 shadow-lg"
          style={{ left: Math.min(Math.max(xOf(hover) - 70, 0), Math.max(0, width - 160)), top: Math.max(0, (h.avg != null ? yOf(h.avg) : 20) - 78) }}
        >
          <div className="font-semibold">{shortDay(h.d)}{h.future ? ' · forecast' : ''}</div>
          <div className="tabular-nums">{fmt(h.value)} that day</div>
          {h.avg != null && <div className="tabular-nums text-ink-300">{fmt(h.avg)} 7-day average</div>}
        </div>
      )}

      <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1 px-1 text-xs text-ink-600">
        <span className="inline-flex items-center gap-2"><i className="inline-block w-2.5 h-3 rounded-sm" style={{ background: BAR }} />Each day</span>
        <span className="inline-flex items-center gap-2"><i className="inline-block w-5 h-[3px] rounded-full" style={{ background: ACCENT }} />7-day average</span>
        {forecast.length > 0 && (
          <span className="inline-flex items-center gap-2">
            <i className="inline-block w-5 h-0 border-t-[3px] border-dotted" style={{ borderColor: ACCENT }} />Forecast
          </span>
        )}
      </div>
    </div>
  );
}

export function Sparkline({ values = [], stroke = '#b3a9fb', fill, width = 120, height = 36 }) {
  const uid = useId().replace(/:/g, '');
  if (values.length < 2) return null;
  const lo = Math.min(...values); const hi = Math.max(...values);
  const x = (i) => 2 + (i / (values.length - 1)) * (width - 4);
  const y = (v) => 3 + (height - 6) - ((v - lo) / Math.max(hi - lo, 1e-9)) * (height - 6);
  const pts = values.map((v, i) => [x(i), y(v)]);
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" height={height} aria-hidden="true">
      {fill && (
        <>
          <defs>
            <linearGradient id={`s${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity="0.35" /><stop offset="100%" stopColor={stroke} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${curve(pts)} L${x(values.length - 1)},${height} L${x(0)},${height} Z`} fill={`url(#s${uid})`} />
        </>
      )}
      <path d={curve(pts)} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default DemandChart;
