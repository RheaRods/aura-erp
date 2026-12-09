import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { inr } from './ui';

// Shared chart pieces for Finance and Reports (built on Recharts).
export const C = {
  blue: '#5546e0', emerald: '#57b894', amber: '#f2b35d', rose: '#e4607f', violet: '#9288f5', cyan: '#6fb0ee',
  slate: '#a9a5c9', grid: '#e6e4f6', axis: '#68668a',
};
export const SERIES = [C.blue, C.emerald, C.amber, C.violet, C.cyan, C.rose];

// ₹12.7L, ₹1.4Cr, ₹45K (Indian short form)
export const compact = (n) => {
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  const t = (x, d) => parseFloat(x.toFixed(d));              // 7.00 -> 7, 10.50 -> 10.5
  if (a >= 1e7) return `${s}₹${t(a / 1e7, 2)}Cr`;
  if (a >= 1e5) return `${s}₹${t(a / 1e5, a >= 1e6 ? 1 : 2)}L`;
  if (a >= 1e3) return `${s}₹${t(a / 1e3, a >= 1e4 ? 0 : 1)}K`;
  return `${s}₹${a}`;
};
export const axisProps = { tick: { fontSize: 12, fill: C.axis }, tickLine: false, axisLine: false };
export const gridProps = { stroke: C.grid, strokeDasharray: '3 3', vertical: false };
export const num = (n) => Number(n).toLocaleString('en-IN');

/* ---------- Tooltip ---------- */
export function ChartTip({ active, payload, label, fmt = inr, hide = [] }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => p.value != null && !hide.includes(p.dataKey) && p.name !== 'base');
  if (!rows.length) return null;
  return (
    <div className="bg-white rounded-2xl shadow-[0_18px_50px_-12px_rgba(40,34,110,0.35)] px-3.5 py-2.5 text-xs">
      {label != null && <div className="font-semibold text-ink-900 mb-1">{label}</div>}
      {rows.map((p) => (
        <div key={p.dataKey + p.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-ink-600">
            <i className="w-2 h-2 rounded-full inline-block" style={{ background: p.color || p.payload?.fill }} />{p.name}
          </span>
          <b className="text-ink-900">{fmt(p.value, p)}</b>
        </div>
      ))}
    </div>
  );
}

export const LegendRow = ({ items }) => (
  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
    {items.map(([label, color, dashed]) => (
      <span key={label} className="flex items-center gap-1.5">
        <i className="inline-block" style={dashed ? { width: 12, borderTop: `2px dashed ${color}` } : { width: 10, height: 10, borderRadius: 3, background: color }} />{label}
      </span>
    ))}
  </span>
);

export { Delta, Kpi as StatCard } from './ui';

/* ---------- Donut with legend ---------- */
export function Donut({ data, colors = SERIES, centerLabel, centerValue, fmt = inr, height = 200, stack = false }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const side = stack ? '' : 'sm:w-1/2';
  return (
    <div className={`flex flex-col ${stack ? '' : 'sm:flex-row'} items-center gap-4`}>
      <div className={`relative w-full ${side}`} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none">
              {data.map((d, i) => <Cell key={d.name} fill={d.color || colors[i % colors.length]} />)}
            </Pie>
            <Tooltip content={<ChartTip fmt={fmt} />} />
          </PieChart>
        </ResponsiveContainer>
        {centerValue != null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-lg font-bold text-ink-900 leading-tight">{centerValue}</span>
            <span className="text-xs text-ink-500">{centerLabel}</span>
          </div>
        )}
      </div>
      <ul className={`w-full ${side} space-y-2`}>
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2 text-ink-700 min-w-0">
              <i className="w-2.5 h-2.5 rounded-[4px] flex-shrink-0" style={{ background: d.color || colors[i % colors.length] }} />
              <span className="truncate">{d.name}</span>
            </span>
            <span className="text-ink-500 whitespace-nowrap"><b className="text-ink-900">{fmt(d.value)}</b> · {Math.round((d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Half-circle gauge ---------- */
export function Gauge({ value, max = 100, label, color = C.blue, suffix = '%' }) {
  const pct = Math.max(0, Math.min(1, value / max));
  const r = 52, cx = 60, cy = 60, circ = Math.PI * r;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 120 70" className="w-full max-w-[150px]" role="img" aria-label={`${label}: ${value}${suffix}`}>
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="#e6e4f6" strokeWidth="11" strokeLinecap="round" />
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke={color} strokeWidth="11" strokeLinecap="round"
          strokeDasharray={`${circ * pct} ${circ}`} />
        <text x={cx} y={cy - 6} textAnchor="middle" className="fill-ink-900" style={{ fontSize: 20, fontWeight: 700 }}>{value}{suffix}</text>
      </svg>
      <span className="text-xs font-medium text-ink-500 -mt-1">{label}</span>
    </div>
  );
}

/* ---------- Stacked 100% bar ("where each ₹100 goes") ---------- */
export function SplitBar({ parts }) {
  const total = parts.reduce((s, p) => s + Math.max(p.value, 0), 0) || 1;
  return (
    <div>
      <div className="flex h-4 rounded-full overflow-hidden bg-ink-100">
        {parts.map((p) => <div key={p.name} title={`${p.name}: ${inr(p.value)}`} style={{ width: `${(Math.max(p.value, 0) / total) * 100}%`, background: p.color }} />)}
      </div>
      <ul className="mt-3 space-y-1.5">
        {parts.map((p) => (
          <li key={p.name} className="flex justify-between text-sm">
            <span className="flex items-center gap-2 text-ink-700"><i className="w-2.5 h-2.5 rounded-[4px]" style={{ background: p.color }} />{p.name}</span>
            <b className="text-ink-900">₹{((Math.max(p.value, 0) / total) * 100).toFixed(0)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Heatmap (rows x columns) ---------- */
export function Heatmap({ rows, cols, values, unit = 'orders' }) {
  const max = Math.max(...values.flat());
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[480px]">
        <div className="grid gap-1" style={{ gridTemplateColumns: `36px repeat(${cols.length}, minmax(0, 1fr))` }}>
          <span />
          {cols.map((c) => <span key={c} className="text-[11px] text-ink-500 text-center">{c > 12 ? c - 12 : c}{c >= 12 ? 'p' : 'a'}</span>)}
          {rows.map((r, i) => (
            <React.Fragment key={r}>
              <span className="text-xs text-ink-500 flex items-center">{r}</span>
              {values[i].map((v, j) => (
                <div key={j} title={`${r} ${cols[j] > 12 ? cols[j] - 12 : cols[j]}${cols[j] >= 12 ? 'pm' : 'am'}: ${v} ${unit}`}
                  className="h-7 rounded-[5px]" style={{ background: C.blue, opacity: 0.08 + 0.92 * (v / max) }} />
              ))}
            </React.Fragment>
          ))}
        </div>
        <div className="flex items-center gap-2 mt-3 text-[11px] text-ink-500 justify-end">
          Quiet <span className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${C.blue}18, ${C.blue})` }} /> Busy
        </div>
      </div>
    </div>
  );
}

/* ---------- Small progress row ---------- */
export const ShareBar = ({ pct, color = C.blue }) => (
  <div className="w-24 h-1.5 bg-ink-100 rounded-full overflow-hidden inline-block align-middle">
    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
  </div>
);

/* ---------- CSV download for the Export buttons ---------- */
export function downloadCsv(name, header, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
