import React, { useCallback, useEffect, useState } from 'react';
import '@fontsource-variable/urbanist';
import '@/modules/procurement/procurement.css';
import {
  AlertTriangle, BarChart3, CalendarClock, Gauge, PackageCheck, RefreshCw, Snail, TrendingUp, Truck,
} from 'lucide-react';
import { TabSwitch } from '@/components/ui/TabSwitch';
import { Button, Card, EmptyBlock, ErrorNote, Notice } from '@/modules/procurement/components/ui';
import { PageHead, StatCard, StatRow } from '@/modules/procurement/components/board';
import { forecastApi } from '../forecastApi';
import { DemandBoard } from '../components/DemandBoard';
import { SlowBoard } from '../components/SlowBoard';
import { ReorderFilters } from '../components/ReorderFilters';
import { AccuracyBoard } from '../components/AccuracyBoard';
import { ReorderCard } from '../components/ReorderCard';
import {
  pct, shortDay,
} from '../components/ForecastUi';

/*
 * Demand Forecast.
 *
 * Works out what will sell next from the shop's own sales, and leaves
 * suggestions. It is plain statistics, not an agent, so the same sales always
 * give the same forecast. It never places an order and never changes a reorder
 * level: it only records what a person decides about each card.
 */
const TABS = [
  { value: 'demand', label: 'Demand', icon: TrendingUp },
  { value: 'reorder', label: 'Reorder', icon: PackageCheck },
  { value: 'slow', label: 'Slow movers', icon: Snail },
  { value: 'accuracy', label: 'Accuracy', icon: Gauge },
];

// A run saved before the two kinds of card existed has only the old list. Show
// what it suggested rather than a blank page; the next run replaces it.
function withCards(d) {
  if (d.suggestions) return d;
  const suggestions = (d.reorder || []).filter((c) => c.order_now > 0).map((c) => ({
    product_id: c.product_id, product_name: c.product_name, category: c.category, stock: c.stock,
    days_left: c.days_left, run_out: c.run_out, kind: 'forecast', priority: 'high',
    order_now: c.order_now, reason: c.reason,
  }));
  return {
    ...d, suggestions, older_run: true,
    summary: { ...d.summary, level_cards: 0, forecast_cards: suggestions.length },
  };
}

export function ForecastPage({ showToast = () => {} }) {
  // Start from what this device saw last: the page opens filled, then refreshes behind it.
  const [state, setState] = useState(() => {
    const c = forecastApi.cached();
    return { loading: !c, error: null, data: c ? withCards(c) : null };
  });
  const [running, setRunning] = useState(false);
  const [tab, setTab] = useState('demand');
  const [decisions, setDecisions] = useState(() => forecastApi.cached()?.decisions || {});

  const load = useCallback(async () => {
    try {
      const d = await forecastApi.latest();
      setState({ loading: false, error: null, data: d.status === 'ok' ? withCards(d) : null });
      setDecisions(d.decisions || {});
    } catch (e) {
      // A failed refresh must not wipe a page that is already showing.
      setState((s) => (s.data ? s : { loading: false, error: e.message, data: null }));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    setRunning(true);
    try {
      const d = await forecastApi.run();
      setState({ loading: false, error: null, data: withCards(d) });
      setDecisions(d.decisions || {});
      showToast('Forecast updated from your latest sales.');
    } catch (e) {
      showToast(e.message || 'The forecast could not be made.', 'error');
    } finally {
      setRunning(false);
    }
  };

  // Approve / edit quantity / remove. Saved straight away; nothing is ordered.
  const decide = async (item, patch) => {
    try {
      await forecastApi.decide({
        product_id: item.product_id, as_of: state.data.as_of,
        status: patch.status, quantity: patch.quantity, suggested: item.order_now,
      });
      setDecisions((cur) => ({ ...cur, [item.product_id]: { status: patch.status, quantity: patch.quantity } }));
      forecastApi.rememberDecision(item.product_id, { status: patch.status, quantity: patch.quantity });
      const word = { approved: 'Approved', removed: 'Removed', pending: 'Updated' }[patch.status];
      showToast(`${word}: ${item.product_name}${patch.status === 'approved' ? ` (${patch.quantity} units)` : ''}.`);
    } catch (e) {
      showToast(e.message || 'Could not save that.', 'error');
      throw e;
    }
  };

  const d = state.data;
  const head = (
    <PageHead
      title="Demand Forecast"
      subtitle="What will sell next, worked out from your own sales."
      actions={(
        <>
          <Button variant="primary" busy={running} onClick={run}>
            <RefreshCw className="w-4 h-4" /> {d ? 'Update forecast' : 'Run forecast'}
          </Button>
        </>
      )}
    />
  );

  if (state.loading) {
    // The shape of the page, so nothing jumps when the numbers arrive.
    const block = 'rounded-[26px] bg-white/60 motion-safe:animate-pulse';
    return (
      <div className="procurement" aria-busy="true">
        {head}
        <div className={`${block} h-12 w-full max-w-md mb-4`} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-28`} />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className={`${block} h-96 lg:col-span-8`} />
          <div className={`${block} h-96 lg:col-span-4`} />
        </div>
      </div>
    );
  }
  if (state.error) return <div className="procurement">{head}<ErrorNote>{state.error}</ErrorNote></div>;
  if (!d) {
    return (
      <div className="procurement">
        {head}
        <Card>
          <EmptyBlock
            icon={BarChart3}
            title="No forecast yet"
            text="Run it once and it reads your sales, your stock history and your batches. It takes a few seconds."
          />
        </Card>
      </div>
    );
  }

  const s = d.summary;
  return (
    <div className="procurement">
      {head}

      <div className="mb-5">
        <TabSwitch tone="light" label="Forecast sections" value={tab} onChange={setTab}
                   tabs={TABS.map((t) => (t.value === 'reorder' ? { ...t, count: d.suggestions.filter((c) => !decisions[c.product_id]).length } : t))} />
      </div>

      {d.stale_days > 1 && (
        <div className="mb-4">
          <Notice tone="amber">
            The latest sales on record are from {shortDay(d.as_of)}, {d.stale_days} days ago. Everything below is as of that day.
          </Notice>
        </div>
      )}

      {d.older_run && (
        <div className="mb-4">
          <Notice tone="blue">This is your earlier forecast, shown as it was. Press "Update forecast" when you want it recalculated with the new cards.</Notice>
        </div>
      )}

      {tab === 'demand' && (
        <>
          <StatRow>
            <StatCard label="Reorder level" value={s.level_cards} unit="products" icon={Truck} tone="red"
                      note="touching or close to their reorder level" />
            <StatCard label="In demand" value={s.forecast_cards} unit="products" icon={AlertTriangle} tone="amber"
                      note="the forecast says to order or watch" />
            <StatCard label="Slow movers" value={s.slow} unit="products" icon={Snail} tone="iris"
                      note="among the slowest on their shelf" />
            <StatCard label="Expiry risk" value={s.wastage} unit="batches" icon={CalendarClock} tone="green"
                      note="may not sell before they expire" />
          </StatRow>

          <DemandBoard data={d} />
        </>
      )}

      {tab === 'reorder' && <ReorderTab data={d} decisions={decisions} onDecide={decide} />}
      {tab === 'slow' && <SlowTab data={d} />}
      {tab === 'accuracy' && <AccuracyBoard data={d} />}
    </div>
  );
}

/* ------------------------------------------------------------------ Reorder */

function ReorderTab({ data, decisions, onDecide }) {
  const [kind, setKind] = useState('all');
  const [filter, setFilter] = useState('review');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('urgent');
  const st = (c) => decisions[c.product_id]?.status || 'none';
  const q = query.trim().toLowerCase();
  const found = data.suggestions.filter((c) => !q || `${c.product_name} ${c.category}`.toLowerCase().includes(q));
  const byKind = found.filter((c) => kind === 'all' || c.kind === kind);
  const tests = {
    review: (c) => st(c) !== 'approved' && st(c) !== 'removed',
    approved: (c) => st(c) === 'approved',
    removed: (c) => st(c) === 'removed',
  };
  const statuses = Object.fromEntries(Object.entries(tests).map(([k, f]) => [k, byKind.filter(f).length]));
  const kinds = {
    all: found.length,
    level: found.filter((c) => c.kind === 'level').length,
    forecast: found.filter((c) => c.kind === 'forecast').length,
  };
  const sorters = {
    urgent: null, // the order the forecast gave: most urgent first
    qty: (a, b) => (decisions[b.product_id]?.quantity ?? b.order_now) - (decisions[a.product_id]?.quantity ?? a.order_now),
    stock: (a, b) => a.stock - b.stock,
    name: (a, b) => a.product_name.localeCompare(b.product_name),
  };
  const shown = byKind.filter(tests[filter]).slice().sort(sorters[sort] || (() => 0));
  const dirty = q !== '' || kind !== 'all' || filter !== 'review' || sort !== 'urgent';
  const clear = () => { setQuery(''); setKind('all'); setFilter('review'); setSort('urgent'); };
  const empty = q ? 'No suggestion matches that search.' : {
    review: 'Nothing is waiting for a decision.',
    approved: 'Nothing approved yet.',
    removed: 'Nothing removed.',
  }[filter];

  return (
    <div className="space-y-4">
      <ReorderFilters
        query={query} onQuery={setQuery} kind={kind} onKind={setKind} kinds={kinds}
        status={filter} onStatus={setFilter} statuses={statuses}
        sort={sort} onSort={setSort} dirty={dirty} onClear={clear}
      />
      {shown.length === 0 ? (
        <Card><EmptyBlock icon={PackageCheck} title="Nothing here" text={empty} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <ReorderCard key={c.product_id} item={c} decision={decisions[c.product_id]} onDecide={onDecide} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- Demand */

/* --------------------------------------------------------------------- Slow */

function SlowTab({ data }) {
  const rows = data.slow.products;
  const pairs = data.slow.pairings;
  return (
    <div className="space-y-4">
      <SlowBoard data={data} />

      <Card title="Sells well with" subtitle="Only shown when a product is bought alongside another far more often than chance would explain.">
        {pairs.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-ink-600">
            No reliable pairing found. Several pairs looked promising, but with this many to try, some always look good by luck,
            so none is suggested. This will change as more orders come in.
          </p>
        ) : (
          <ul className="px-5 pb-5 space-y-2">
            {pairs.map((p) => (
              <li key={`${p.product_id}-${p.partner_id}`} className="text-sm text-ink-700">
                <span className="font-semibold text-ink-900">{p.product_name}</span> is bought with{' '}
                <span className="font-semibold text-ink-900">{p.partner_name}</span> in {pct(p.conf)} of its orders
                ({p.lift}x more than usual).
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* ----------------------------------------------------------------- Accuracy */

export default ForecastPage;
