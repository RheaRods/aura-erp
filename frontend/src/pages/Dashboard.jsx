import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AssistantChat } from '../components/ui/AssistantChat';
import { ShelfArt } from '../components/ui/ShelfArt';
import { Avatar, Split } from '../modules/procurement/components/board';
import { useCurrentUser } from '../lib/auth/CurrentUserContext';

// Example numbers, until the Sales and Inventory modules are connected.
const WEEK = [
  { day: 'Mon', lakh: 2.4 },
  { day: 'Tue', lakh: 2.8 },
  { day: 'Wed', lakh: 3.1 },
  { day: 'Thu', lakh: 2.7 },
  { day: 'Fri', lakh: 3.4 },
  { day: 'Sat', lakh: 4.1 },
  { day: 'Sun', lakh: 3.8 },
];
const STOCK = [
  { label: 'Healthy', percent: 82, skus: 820, dot: 'bg-iris-500' },
  { label: 'Running low', percent: 13, skus: 130, dot: 'bg-amber-400' },
  { label: 'Out of stock', percent: 5, skus: 50, dot: 'bg-white border-[1.5px] border-dashed border-rose-400' },
];
const STATUS = {
  Approved: 'bg-emerald-100 text-emerald-800',
  Pending: 'bg-amber-100 text-amber-900',
  Received: 'bg-iris-100 text-iris-800',
};

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** "Test Manager" -> "Test". Falls back to a neutral word if the name is blank. */
function firstNameOf(user) {
  const full = (user?.name ?? '').trim();
  return full ? full.split(/\s+/)[0] : 'there';
}

export function Dashboard({ purchaseOrders, onOpenProcurement }) {
  const { user } = useCurrentUser();
  const name = firstNameOf(user);
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="pb-20 text-ink-900">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 mb-6">
        <div>
          <h2 className="text-4xl md:text-5xl font-bold tracking-tight leading-none">{greeting()}, {name}</h2>
          <p className="mt-3 text-ink-500">Here's what's happening across your retail operations today.</p>
        </div>
        <p className="font-semibold text-ink-700">{today}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <SalesWeek />
        <section className="rise flex flex-col rounded-[30px] bg-gradient-to-br from-[#5b50d3] to-[#6a5fdb] text-white overflow-hidden">
          <div className="p-6 pb-8">
            <h3 className="font-semibold text-white/90">Today's sales</h3>
            <p className="mt-2 text-[2.75rem] leading-none font-bold tracking-tight tabular-nums">₹3,42,850</p>
            <p className="mt-3 text-white/90"><b className="text-white">12.6% more</b> than yesterday</p>
          </div>
          <div className="mt-auto px-6 pb-6"><ShelfArt className="block w-full" board="#453bb0" /></div>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Figure label="Total stock value" value="₹24,86,420" note="8.4% more than last month">
          <Versus before={100 / 1.084} beforeLabel="Last month" nowLabel="Now" />
        </Figure>
        <Figure label="Pending orders" value="42" note="12 need approval">
          <Split parts={[{ label: 'Need approval', value: 12, className: 'bg-amber-400' }, { label: 'Other', value: 30, className: 'bg-iris-300' }]} />
        </Figure>
        <Figure label="Low stock alerts" value="18" note="5 are critical">
          <Split parts={[{ label: 'Critical', value: 5, className: 'bg-rose-500' }, { label: 'Low', value: 13, className: 'bg-amber-400' }]} />
        </Figure>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <StockShelves />
        <section className="rise rounded-[30px] bg-white p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xl font-bold tracking-tight">Recent purchase orders</h3>
            <button type="button" onClick={onOpenProcurement} className="inline-flex items-center gap-1 text-sm font-semibold text-iris-700 hover:underline">
              View all <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
          <ul className="mt-3 divide-y divide-ink-100">
            {purchaseOrders.slice(0, 4).map((po) => (
              <li key={po.id} className="flex items-center gap-3 py-3.5 last:pb-0">
                <Avatar name={po.product} />
                <div className="flex-1 min-w-0">
                  <p className="font-bold truncate">{po.product}</p>
                  <p className="text-sm text-ink-500 truncate">{po.supplier} · {po.id}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums">₹{po.estimatedCost.toLocaleString('en-IN')}</p>
                  <span className={`inline-block mt-0.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[po.status] || 'bg-rose-100 text-rose-800'}`}>{po.status}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <AssistantChat name={name} />
    </div>
  );
}

/** Seven days of sales. The best day stands out. */
function SalesWeek() {
  const best = WEEK.reduce((a, b) => (b.lakh > a.lakh ? b : a));
  const total = WEEK.reduce((sum, d) => sum + d.lakh, 0);
  return (
    <section className="rise rounded-[30px] bg-ink-900 text-white p-5 md:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-xl font-bold tracking-tight">Sales in the last 7 days</h3>
        <p className="text-ink-300"><b className="text-white tabular-nums">₹{total.toFixed(1)} lakh</b> in total</p>
      </div>
      <ul className="mt-6 flex items-end gap-2 sm:gap-3 h-60">
        {WEEK.map((d) => {
          const top = d === best;
          return (
            <li key={d.day} className="flex-1 min-w-0 h-full flex flex-col justify-end text-center">
              <span className={`mb-2 text-[13px] sm:text-sm tabular-nums whitespace-nowrap ${top ? 'font-bold' : 'text-ink-300'}`}>₹{d.lakh}L</span>
              <span
                className={`block rounded-[14px] sm:rounded-[18px] ${top ? 'bg-gradient-to-b from-[#f2b35d] to-[#e9973c]' : 'bg-gradient-to-b from-iris-500 to-iris-600'}`}
                style={{ height: `${(d.lakh / best.lakh) * 76}%` }}
              />
              <span className={`mt-2.5 text-sm ${top ? 'font-bold' : 'text-ink-300'}`}>{d.day}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Figure({ label, value, note, children }) {
  return (
    <section className="rise flex flex-col rounded-[26px] bg-white">
      <div className="px-5 pt-5 pb-4">
        <h3 className="text-sm font-semibold text-ink-600">{label}</h3>
        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{value}</p>
        <p className="mt-0.5 text-sm text-ink-500">{note}</p>
      </div>
      <div className="mt-auto">{children}</div>
    </section>
  );
}

/** Two bars on the same scale: before, and now (100). */
function Versus({ before, beforeLabel, nowLabel }) {
  const row = (label, width, color) => (
    <div className="flex items-center gap-3 text-xs text-ink-500">
      <span className="w-16 whitespace-nowrap">{label}</span>
      <span className="flex-1"><span className={`block h-2.5 rounded-full ${color}`} style={{ width: `${width}%` }} /></span>
    </div>
  );
  return <div className="px-5 pb-5 space-y-1.5">{row(beforeLabel, before, 'bg-iris-200')}{row(nowLabel, 100, 'bg-iris-600')}</div>;
}

/** 100 places on 4 shelves: each one is 1% of the products. */
function StockShelves() {
  const places = STOCK.flatMap((s) => Array(s.percent).fill(s));
  return (
    <section className="rise flex flex-col rounded-[30px] bg-white p-5 md:p-6">
      <h3 className="text-xl font-bold tracking-tight">Inventory health</h3>
      <p className="mt-1 text-sm text-ink-500">Each block is 1 in every 100 products.</p>
      <div className="my-5 space-y-3" role="img" aria-label={STOCK.map((s) => `${s.label} ${s.percent}%`).join(', ')}>
        {[0, 1, 2, 3].map((shelf) => (
          <div key={shelf} className="border-b-[5px] border-ink-200 rounded-b-sm px-1">
            <div className="flex items-end gap-[3px] sm:gap-1 h-8">
              {places.slice(shelf * 25, shelf * 25 + 25).map((s, i) => (
                <span key={i} className={`flex-1 rounded-t-[4px] ${s.dot}`} style={{ height: `${58 + ((shelf * 7 + i * 5) % 4) * 14}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <dl className="mt-auto grid grid-cols-3 gap-3">
        {STOCK.map((s) => (
          <div key={s.label}>
            <dt className="flex items-center gap-1.5 text-[13px] text-ink-600"><span className={`w-2.5 h-2.5 flex-shrink-0 rounded-[3px] ${s.dot}`} />{s.label}</dt>
            <dd className="mt-0.5"><b className="text-xl tabular-nums">{s.percent}%</b> <span className="block sm:inline text-[13px] text-ink-500">{s.skus} products</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}