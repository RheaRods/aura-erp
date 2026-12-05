import React, { useCallback, useEffect, useMemo, useState } from 'react';
import '@fontsource-variable/urbanist';
import '@/modules/procurement/procurement.css';
import { Ban, Lightbulb, Play, Radar, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import { TabSwitch } from '@/components/ui/TabSwitch';
import { Button, Card, ErrorNote, Table } from '@/modules/procurement/components/ui';
import {
  Avatar, Bars, PageHead, Split, StatCard, StatRow,
} from '@/modules/procurement/components/board';
import { trendsApi } from '../trendsApi';
import { DecisionDrawer } from '../components/DecisionDrawer';
import { RunEngine } from '../components/RunEngine';
import { TrendCard } from '../components/TrendCard';
import { KindSplitDonut, PriorityChip, StatusChip } from '../components/TrendUi';

/*
 * Trend Analyzer.
 *
 * The agent watches the outside world, decides what could matter to this shop,
 * and leaves a card for the manager. It never orders anything: approving only
 * records that a person agreed.
 *
 * Built from the shared parts in DESIGN.md so this page looks like the rest of
 * the app.
 */

const TABS = [
  { id: 'stocked', label: 'Trending now', icon: TrendingUp },
  { id: 'new', label: 'New products', icon: Sparkles },
  { id: 'blocked', label: 'Blocked', icon: Ban },
];

const DECISIONS = [
  { value: 'pending', label: 'To review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Not now' },
  { value: 'ignored', label: 'Never again' },
  { value: '', label: 'All' },
];

const PRIORITY_ORDER = { urgent: 0, high: 1, normal: 2, low: 3 };

const title = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** Turns a saved recommendation row into what the board shows. */
function fromRecommendation(r) {
  const original = r.original_payload_json || {};
  const payload = r.payload_json || {};
  return {
    key: `rec-${r.recommend_id}`,
    id: r.recommend_id,
    kind: 'stocked',
    name: r.product_name,
    status: r.status,
    priority: r.priority,
    quantity: r.recommend_qty,
    aiQuantity: original.suggested_qty ?? null,
    score: original.trend_score ?? null,
    direction: original.trend_direction ?? null,
    confidence: original.trend_confidence ?? null,
    stock: original.stock_now ?? null,
    cover: original.days_of_cover ?? null,
    daily: original.avg_daily_sales ?? null,
    keywords: payload.keywords || original.keywords || [],
    note: original.note || r.reason,
    evidence: r.evidence || [],
    history: payload.history || [],
    decisionNote: r.rejection_reason || null,
    edited: r.edited,
  };
}

/** Turns a saved new-product idea into what the board shows. */
function fromIdea(o, insight) {
  const summary = insight?.source_summary || {};
  return {
    key: `idea-${o.opportunity_id}`,
    id: o.opportunity_id,
    kind: 'new',
    name: o.product_name,
    status: o.decision_status || 'pending',
    priority: o.priority,
    quantity: o.recommendation_qty,
    aiQuantity: (o.decision_history || [])[0]?.quantity_before ?? o.recommendation_qty,
    score: insight?.trend_score ?? null,
    direction: summary.direction ?? null,
    confidence: summary.confidence ?? null,
    category: insight?.category ?? null,
    evidence: summary.evidence || [],
    history: o.decision_history || [],
    decisionNote: o.decision_note || null,
    note: insight?.reason || '',
  };
}

export function TrendsPage({ showToast = () => {} }) {
  const { profile } = useCurrentUser();
  const by = profile?.full_name || 'Manager';

  const [tab, setTab] = useState('stocked');
  const [status, setStatus] = useState('pending');
  const [detail, setDetail] = useState(null);
  const [blocked, setBlocked] = useState([]);
  const [state, setState] = useState({ loading: true, error: null });
  const [running, setRunning] = useState(false);
  const [decision, setDecision] = useState(null);
  const [blocking, setBlocking] = useState(false);

  const load = useCallback(async () => {
    setState({ loading: true, error: null });
    try {
      const runs = await trendsApi.runs();
      const latest = Array.isArray(runs) ? runs[0] : null;
      const [full, blockList] = await Promise.all([
        latest ? trendsApi.run(latest.run_id) : Promise.resolve(null),
        trendsApi.blocked().catch(() => ({ blocked: [] })),
      ]);
      setDetail(full);
      setBlocked(blockList.blocked || []);
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: e.message });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const insightsById = useMemo(() => {
    const map = {};
    (detail?.insights || []).forEach((i) => { map[i.insights_id] = i; });
    return map;
  }, [detail]);

  const stocked = useMemo(
    () => (detail?.recommendations || []).map(fromRecommendation),
    [detail],
  );

  const ideas = useMemo(
    () => (detail?.opportunities || [])
      .filter((o) => o.inventory_status === 'new_product_opportunity')
      .map((o) => fromIdea(o, insightsById[o.insights_id])),
    [detail, insightsById],
  );

  // Trending now is everything the run turned up, new and stocked together,
  // each card saying which it is. New products narrows to the new ones.
  const all = tab === 'new' ? ideas : [...stocked, ...ideas];
  const rows = all
    .filter((r) => !status || r.status === status)
    .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || (b.score ?? 0) - (a.score ?? 0));
  const everything = [...stocked, ...ideas];
  const glanceRows = [...all].sort(
    (a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || (b.score ?? 0) - (a.score ?? 0),
  );
  const countOf = (s) => all.filter((r) => !s || r.status === s).length;

  const waiting = [...stocked, ...ideas].filter((r) => r.status === 'pending');
  const urgent = waiting.filter((r) => r.priority === 'urgent' || r.priority === 'high');
  const sources = detail?.sources || [];
  const sourcesOk = sources.filter((s) => s.status === 'ok').length;

  // --- decisions -----------------------------------------------------------

  const decide = async ({ quantity, note }) => {
    const { mode, item } = decision;
    const api = item.kind === 'new'
      ? { approve: trendsApi.ideaApprove, reject: trendsApi.ideaReject, ignore: trendsApi.ideaIgnore, edit: trendsApi.ideaEdit }
      : { approve: trendsApi.approve, reject: trendsApi.reject, ignore: trendsApi.ignore, edit: trendsApi.edit };

    const body = { decided_by: by };
    if (quantity !== undefined) body.quantity = quantity;
    if (note) body[mode === 'reject' ? 'reason' : 'note'] = note;

    await api[mode](item.id, body);

    // Ignoring means "never again", so the name goes on the blocked list too.
    if (mode === 'ignore') {
      await trendsApi.block(item.name, note || 'Ignored by the manager', by).catch(() => {});
    }
    showToast(mode === 'ignore' ? `${title(item.name)} will not be suggested again` : `${title(item.name)} ${mode}d`);
    await load();
  };

  const unblock = async (name, kind) => {
    try {
      await trendsApi.unblock(name, kind);
      showToast(`${title(name)} can be suggested again`);
      await load();
    } catch (e) {
      showToast(e.message, 'error');
    }
  };

  const blockCategory = async ({ note }) => {
    await trendsApi.block(note.trim(), 'Blocked from the Blocked tab', by, 'category');
    showToast(`Nothing from ${title(note.trim())} will be suggested again`);
    setBlocking(false);
    await load();
  };

  // --- blocked tab ---------------------------------------------------------

  if (tab === 'blocked') {
    return (
      <Shell onRun={() => setRunning(true)} running={running} onFinished={load} state={state}>
        <div className="mb-5">
          <TabSwitch
            tone="light"
            label="Which suggestions to show"
            value={tab}
            onChange={setTab}
            tabs={TABS.map(({ id, label, icon }) => ({ value: id, label, icon }))}
          />
        </div>

        <Card
          title="Never suggest these again"
          subtitle="Ignoring a card adds the product here. You can also shut out a whole shelf, so every brand of it is dropped at once."
          actions={<Button variant="primary" onClick={() => setBlocking(true)}><Ban className="w-4 h-4" /> Block a category</Button>}
        >
          {blocked.length === 0
            ? <p className="px-5 pb-5 text-ink-500">Nothing blocked yet. Use “Never again” on a card you don’t want, or shut out a whole shelf.</p>
            : (
              <Table
                columns={[
                  { key: 'name', label: 'Name', render: (b) => <span className="font-semibold capitalize">{b.name}</span> },
                  {
                    key: 'kind',
                    label: 'Blocks',
                    render: (b) => (b.kind === 'category'
                      ? <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold border bg-iris-50 text-iris-700 border-iris-200">the whole shelf</span>
                      : <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold border bg-ink-100 text-ink-600 border-ink-200">this product</span>),
                  },
                  { key: 'reason', label: 'Why', render: (b) => b.reason || '—' },
                  { key: 'blocked_by', label: 'By', render: (b) => b.blocked_by || '—' },
                  { key: 'blocked_at', label: 'When', render: (b) => (b.blocked_at || '').slice(0, 10) },
                  { key: 'undo', label: '', align: 'right', render: (b) => <Button onClick={() => unblock(b.name, b.kind)}>Allow again</Button> },
                ]}
                rows={blocked}
                rowKey={(b) => `${b.kind}-${b.name}`}
              />
            )}
        </Card>

        <DecisionDrawer
          open={blocking}
          mode="blockCategory"
          item={{ name: 'a whole category' }}
          onClose={() => setBlocking(false)}
          onConfirm={blockCategory}
        />
      </Shell>
    );
  }

  // --- the two card tabs ---------------------------------------------------

  return (
    <Shell onRun={() => setRunning(true)} running={running} onFinished={load} state={state}>
      <StatRow>
        <StatCard label="Waiting for you" icon={Lightbulb} value={waiting.length} unit={waiting.length === 1 ? 'card' : 'cards'}
                  note={urgent.length ? `${urgent.length} worth looking at first` : 'nothing urgent'}>
          <Split parts={[
            { label: 'Already stocked', value: stocked.filter((r) => r.status === 'pending').length, className: 'bg-iris-500' },
            { label: 'New to you', value: ideas.filter((r) => r.status === 'pending').length, className: 'bg-amber-400' },
          ]} />
        </StatCard>

        <StatCard label="Trending, already stocked" icon={TrendingUp} value={stocked.length} unit="found"
                  note="products on your shelves with outside interest" />

        <StatCard label="New product ideas" icon={Sparkles} tone="amber" value={ideas.length} unit="found"
                  note="not in your Item Master yet" />

        <StatCard label="Sources read" icon={Radar} tone={sourcesOk ? 'green' : 'red'} value={sourcesOk} unit={`of ${sources.length || 3}`}
                  note={sourcesOk ? 'news, searches and video' : 'run the engine to read them'}>
          {sources.length > 0 && (
            <Bars items={sources.map((s) => ({ label: s.source_name?.slice(0, 2) || '?', value: s.status === 'ok' ? 1 : 0, title: s.source_name }))} />
          )}
        </StatCard>
      </StatRow>

      <div className="mb-5">
        <TabSwitch
          tone="light"
          label="Which suggestions to show"
          value={tab}
          onChange={setTab}
          tabs={TABS.map(({ id, label, icon }) => ({ value: id, label, icon }))}
        />
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          {all.length === 0 ? (
            <p className="p-5 text-ink-500">Nothing yet. Run the trend engine.</p>
          ) : (
            <ul className="p-2.5 max-h-[21rem] overflow-y-auto space-y-0.5">
              {glanceRows.map((r) => {
                const waiting = r.status === 'pending';
                const Row = waiting ? 'button' : 'div';
                return (
                  <li key={r.key}>
                    <Row
                      {...(waiting
                        ? { type: 'button', onClick: () => setDecision({ mode: 'approve', item: r }) }
                        : {})}
                      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-[16px] text-left transition-colors ${
                        waiting ? 'hover:bg-iris-50 cursor-pointer' : ''
                      }`}
                    >
                      <Avatar name={r.name} size="w-8 h-8 text-[11px]" />

                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink-900 capitalize truncate">{title(r.name)}</span>
                        <span className="block text-xs text-ink-500 truncate">
                          {r.kind === 'new'
                            ? r.category || 'uncategorised'
                            : (r.keywords || []).join(', ') || 'on your shelves'}
                        </span>
                      </span>

                      <span
                        className={`hidden sm:inline-flex shrink-0 w-[74px] justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          r.kind === 'new' ? 'bg-iris-50 text-iris-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {r.kind === 'new' ? 'New' : 'Stocked'}
                      </span>

                      <span className="shrink-0 flex sm:w-[112px] justify-center">
                        {waiting ? <PriorityChip priority={r.priority} /> : <StatusChip status={r.status} />}
                      </span>

                      <span className="shrink-0 w-10 text-right">
                        <span className="text-sm font-bold text-ink-900 tabular-nums">
                          {r.score != null ? (r.score / 10).toFixed(1) : '--'}
                        </span>
                      </span>
                    </Row>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <div className="p-5">
            <KindSplitDonut
              stocked={everything.filter((r) => r.kind !== 'new').length}
              fresh={everything.filter((r) => r.kind === 'new').length}
            />
          </div>
        </Card>
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <TabSwitch
          label="Filter by what you decided"
          value={status}
          onChange={setStatus}
          tabs={DECISIONS.map((d) => ({ ...d, count: countOf(d.value) }))}
        />
        <p className="text-sm text-ink-500">
          {rows.length} {rows.length === 1 ? 'card' : 'cards'}
          {tab === 'new' ? ' you don\u2019t stock yet' : ' trending right now'}
        </p>
      </div>

      {state.loading && <p className="text-ink-500">Reading the last run\u2026</p>}

      {!state.loading && rows.length === 0 && (
        <Card title={status === 'pending' ? 'Nothing waiting' : 'Nothing under this filter'}>
          <p className="px-5 pb-5 text-ink-500">
            {status === 'pending'
              ? 'Run the trend engine to look at what is happening outside.'
              : 'Try another filter.'}
          </p>
        </Card>
      )}

      {rows.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <TrendCard key={r.key} item={r} onAction={(mode, item) => setDecision({ mode, item })} />
          ))}
        </div>
      )}

      <div className="mt-6">
        <Card title="How the agent decided" subtitle="Every score comes from a written formula, never from the AI.">
          <div className="px-5 pb-5 text-[15px] text-ink-600 space-y-2">
            <p>The AI reads real headlines and names the products in them, then judges whether this shop could sell each one. It never sets a number.</p>
            <p>The direction of a trend is measured from the dates of its own articles, and the score, the match against your Item Master and the suggested quantity all come from formulas. The same news always gives the same result.</p>
            <p className="text-ink-500">Social media reaches us through news coverage and YouTube: Instagram has no public source we could check.</p>
          </div>
        </Card>
      </div>

      <DecisionDrawer
        open={Boolean(decision)}
        mode={decision?.mode}
        item={decision?.item}
        onClose={() => setDecision(null)}
        onConfirm={decide}
      />
    </Shell>
  );
}

/** The page frame: tab bar, heading, run button, and the engine drawer. */
function Shell({ onRun, running, onFinished, state, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (running) setOpen(true); }, [running]);

  return (
    <div className="procurement -mx-2 md:-mx-4 -my-1 md:-my-4 rounded-[32px] bg-page p-3 sm:p-5 md:p-6">
      <PageHead
        title="Trend Analyzer"
        subtitle="What the outside world is buying, and what it means for your shelves."
        actions={
          <>
            <Button onClick={() => window.location.reload()} aria-label="Reload"><RefreshCw className="w-4 h-4" /></Button>
            <Button variant="primary" className="px-5 py-3" onClick={() => { setOpen(true); onRun(); }}>
              <Play className="w-4 h-4" /> Run trend engine
            </Button>
          </>
        }
      />

      {state?.error && (
        <div className="mb-4"><ErrorNote>{state.error}</ErrorNote></div>
      )}

      {children}

      <RunEngine open={open} onClose={() => setOpen(false)} onFinished={onFinished} />
    </div>
  );
}

export default TrendsPage;
