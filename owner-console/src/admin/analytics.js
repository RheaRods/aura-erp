// Demo analytics for the Finance and Reports pages.
// Everything here is generated from fixed numbers (no randomness at runtime), so the charts look the same on every load.
// Replace these helpers with real queries later (sales_order, purchase_orders, invoices ...). See DATA_MAP.md.
import { initialProducts } from './data';

const mulberry = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rand = mulberry(2026);
const sum = (a) => a.reduce((s, x) => s + x, 0);

export const CATEGORIES = ['Grocery', 'Beverages', 'Household', 'Personal Care', 'Stationery'];
export const CAT_SHARE = { Grocery: 0.36, Beverages: 0.24, Household: 0.19, 'Personal Care': 0.13, Stationery: 0.08 };
export const CAT_MARGIN = { Grocery: 0.22, Beverages: 0.34, Household: 0.31, 'Personal Care': 0.42, Stationery: 0.45 };
const PRODUCT_WEIGHT = {
  'GR-1001': 0.45, 'GR-1002': 0.25, 'GR-1003': 0.3, 'BV-2001': 0.55, 'BV-2002': 0.45,
  'HH-3001': 0.4, 'HH-3002': 0.6, 'PC-4001': 1, 'ST-5001': 0.6, 'ST-5002': 0.4,
};

/* ================= Monthly (Finance) ================= */
export const CURRENT_MONTH_REVENUE = 1378480;
const MONTH_LABELS = ['Nov 25', 'Dec 25', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26', 'May 26', 'Jun 26', 'Jul 26', 'Aug 26', 'Sep 26', 'Oct 26'];
const REVENUE_M = [1010000, 1180000, 1040000, 985000, 1075000, 1110000, 1150000, 1130000, 1215000, 1190000, 1291900, CURRENT_MONTH_REVENUE];
const COGS_RATIO = [0.672, 0.661, 0.668, 0.671, 0.665, 0.667, 0.664, 0.669, 0.663, 0.666, 0.664, 0.662];
const OPEX_PAST = [262000, 274000, 268000, 259000, 265000, 271000, 268000, 276000, 270000, 273000, 273000];
export const EXPENSE_CATS = ['Fixed', 'Payroll', 'Utilities', 'Operations', 'Marketing'];
const EXP_SPLIT = { Fixed: 0.311, Payroll: 0.542, Utilities: 0.067, Operations: 0.035, Marketing: 0.045 };
export const EXPENSE_BUDGET = { Fixed: 85000, Payroll: 150000, Utilities: 20000, Operations: 12000, Marketing: 15000 };

// opexNow = total of the live expense list (so adding an expense moves the charts)
export function buildMonthly(opexNow, expenseByCat) {
  const r2 = mulberry(77);
  return MONTH_LABELS.map((m, i) => {
    const revenue = REVENUE_M[i];
    const cogs = Math.round(revenue * COGS_RATIO[i]);
    const last = i === MONTH_LABELS.length - 1;
    const opex = last ? opexNow : OPEX_PAST[i];
    const cats = {};
    EXPENSE_CATS.forEach((c) => { cats[c] = last ? (expenseByCat[c] || 0) : Math.round(opex * EXP_SPLIT[c] * (0.96 + r2() * 0.08)); });
    const gross = revenue - cogs;
    const gstOut = Math.round(revenue * 0.05);
    const gstIn = Math.round(cogs * 0.05 * 0.8);
    const inflow = Math.round(revenue * 0.985);
    const outflow = Math.round(cogs * 0.97) + opex + (gstOut - gstIn);
    return { m, revenue, cogs, opex, gross, net: gross - opex, cats, gstOut, gstIn, gstPay: gstOut - gstIn, inflow, outflow };
  });
}
export function withBalance(rows, opening = 450000) {
  let bal = opening;
  return rows.map((r) => { bal += r.inflow - r.outflow; return { ...r, balance: bal }; });
}
export const totals = (rows) => ({
  revenue: sum(rows.map((r) => r.revenue)), cogs: sum(rows.map((r) => r.cogs)), opex: sum(rows.map((r) => r.opex)),
  gross: sum(rows.map((r) => r.gross)), net: sum(rows.map((r) => r.net)),
  gstPay: sum(rows.map((r) => r.gstPay)), inflow: sum(rows.map((r) => r.inflow)), outflow: sum(rows.map((r) => r.outflow)),
});
export const pctChange = (cur, prev) => (prev ? ((cur - prev) / Math.abs(prev)) * 100 : null);

// Billed vs collected from customer invoices (demo history)
export const COLLECTIONS = [
  { m: 'May', billed: 61000, collected: 54000 }, { m: 'Jun', billed: 72000, collected: 66000 },
  { m: 'Jul', billed: 68000, collected: 70000 }, { m: 'Aug', billed: 85000, collected: 77000 },
  { m: 'Sep', billed: 116500, collected: 73800 }, { m: 'Oct', billed: 94000, collected: 81000 },
];

/* ================= Daily sales (Reports) ================= */
const END = new Date(2026, 9, 31);
const WD = [0.92, 0.88, 0.95, 1.0, 1.12, 1.28, 1.18];           // Mon..Sun
const wdIndex = (d) => (d.getDay() + 6) % 7;
export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const rawDaily = Array.from({ length: 180 }, (_, i) => {
  const d = new Date(END); d.setDate(END.getDate() - (179 - i));
  const trend = 0.8 + 0.26 * (i / 179);
  return { date: d, wd: wdIndex(d), v: trend * WD[wdIndex(d)] * (0.9 + rand() * 0.2), b: 480 + rand() * 90 };
});
const scale = CURRENT_MONTH_REVENUE / sum(rawDaily.slice(-30).map((x) => x.v * 43000));
export const DAILY = rawDaily.map((x) => {
  const sales = Math.round(x.v * 43000 * scale);
  return { label: `${x.date.getDate()} ${x.date.toLocaleString('en-GB', { month: 'short' })}`, wd: x.wd, sales, orders: Math.round(sales / x.b) };
});

export const SALES_PERIODS = [{ label: 'Last 7 days', days: 7 }, { label: 'Last 30 days', days: 30 }, { label: 'Last 90 days', days: 90 }];

export function salesFor(days) {
  const cur = DAILY.slice(-days);
  const prev = DAILY.slice(-2 * days, -days);
  const sales = sum(cur.map((d) => d.sales));
  const orders = sum(cur.map((d) => d.orders));
  const prevSales = sum(prev.map((d) => d.sales));
  const prevOrders = sum(prev.map((d) => d.orders));
  // overlay series: previous period shifted onto the current period's x axis
  const series = cur.map((d, i) => ({ ...d, prev: prev[i]?.sales ?? null }));
  const products = initialProducts.map((p) => {
    const rev = Math.round(sales * CAT_SHARE[p.category] * PRODUCT_WEIGHT[p.sku]);
    const units = Math.round(rev / p.price);
    return { name: p.name, sku: p.sku, category: p.category, units, revenue: rev, profit: Math.round(rev * CAT_MARGIN[p.category]) };
  }).sort((a, b) => b.revenue - a.revenue);
  const categories = CATEGORIES.map((c) => {
    const revenue = Math.round(sales * CAT_SHARE[c]);
    return { name: c, value: revenue, margin: Math.round(CAT_MARGIN[c] * 100), profit: Math.round(revenue * CAT_MARGIN[c]) };
  });
  const stores = [['Bandra West', 0.46], ['Andheri', 0.31], ['Powai', 0.23]].map(([name, s]) => ({ name, value: Math.round(sales * s) }));
  const payments = [['UPI', 0.54], ['Card', 0.22], ['Cash', 0.18], ['Wallet', 0.06]].map(([name, s]) => ({ name, value: Math.round(sales * s) }));
  const byWeekday = WEEKDAY_LABELS.map((name, i) => {
    const rows = cur.filter((d) => d.wd === i);
    return { name, avg: rows.length ? Math.round(sum(rows.map((d) => d.sales)) / rows.length) : 0 };
  });
  return {
    series, sales, orders, prevSales, prevOrders, basket: Math.round(sales / orders), prevBasket: Math.round(prevSales / prevOrders),
    units: sum(products.map((p) => p.units)), products, categories, stores, payments, byWeekday,
    sparkSales: cur.map((d) => d.sales), sparkOrders: cur.map((d) => d.orders),
    sparkBasket: cur.map((d) => Math.round(d.sales / d.orders)),
  };
}

// Orders by weekday x hour (8am to 8pm), used for the "busiest times" heatmap
export const HOURS = Array.from({ length: 13 }, (_, i) => i + 8);
const HOUR_SHAPE = [0.3, 0.5, 0.6, 0.7, 0.9, 0.8, 0.7, 0.8, 1, 1.2, 1.4, 1.1, 0.6];
const rh = mulberry(5);
export const HEATMAP = WD.map((w) => HOUR_SHAPE.map((h) => Math.round(40 * w * h * (0.9 + rh() * 0.2))));

/* ================= Procurement ================= */
export const SUPPLIER_SCORES = [
  { name: 'Urban Stationers', onTime: 96, quality: 98 },
  { name: 'FreshFarm Distributors', onTime: 94, quality: 97 },
  { name: 'Kohinoor Beverages', onTime: 91, quality: 96 },
  { name: 'Sunrise FMCG', onTime: 88, quality: 93 },
  { name: 'CleanCo Supplies', onTime: 82, quality: 90 },
];
