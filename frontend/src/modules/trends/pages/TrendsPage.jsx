import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, AlertCircle, TrendingUp } from 'lucide-react';
import { useCurrentUser } from '../../../lib/auth/CurrentUserContext';
import { trendsApi } from '../trendsApi';
import { RecommendationCard } from '../components/RecommendationCard';
import { IdeaCard } from '../components/IdeaCard';
import { DecisionModal } from '../components/DecisionModal';
import { EventsCalendar } from '../components/EventsCalendar';
import { SOURCE_LABELS, formatUtc } from '../components/TrendUi';

const TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'ignored', label: 'Ignored' },
  { id: 'ideas', label: 'New product ideas' },
  { id: 'calendar', label: 'Events calendar' },
];
const PRIORITY_ORDER = { urgent: 0, high: 1, normal: 2, low: 3 };
const DONE_TEXT = { approve: 'Recommendation approved', reject: 'Recommendation rejected', ignore: 'Recommendation ignored', edit: 'Quantity updated' };

export function TrendsPage({ showToast = () => {} }) {
  const { profile } = useCurrentUser();
  const decidedBy = profile?.full_name || 'Prototype user';

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState('pending');
  const [modal, setModal] = useState(null); // { mode, rec, kind: 'rec' | 'idea' }
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const latest = await trendsApi.latestRun();
      setDetail(latest ? await trendsApi.getRun(latest.run_id) : null);
    } catch (e) {
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const recs = detail?.recommendations || [];
  const insights = detail?.insights || [];
  const ideas = insights.filter((i) => i.source_summary?.match_status === 'new_product_opportunity');
  const opportunities = detail?.opportunities || [];
  const ideaOpp = (insight) => opportunities.find((o) => o.insights_id === insight.insights_id && o.inventory_status === 'new_product_opportunity');
  const ideaStatus = (insight) => ideaOpp(insight)?.decision_status || 'pending';

  const evidenceByKeyword = useMemo(() => {
    const map = {};
    insights.forEach((i) => { map[String(i.product_name).toLowerCase()] = i.source_summary?.evidence || []; });
    return map;
  }, [insights]);

  const counts = {
    pending: recs.filter((r) => r.status === 'pending').length,
    approved: recs.filter((r) => r.status === 'approved').length,
    rejected: recs.filter((r) => r.status === 'rejected').length,
    ignored: recs.filter((r) => r.status === 'ignored').length,
    ideas: ideas.filter((i) => ideaStatus(i) === 'pending').length,
    calendar: null,
  };

  const visibleRecs = recs
    .filter((r) => r.status === tab)
    .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9)
      || (b.original_payload_json?.trend_score ?? 0) - (a.original_payload_json?.trend_score ?? 0));

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await trendsApi.runAgent('Goa');
      showToast(res.status === 'completed' ? 'Scan finished. New recommendations are ready.' : 'The scan ran, but no source worked.', res.status === 'completed' ? 'success' : 'error');
      setTab('pending');
      await load();
    } catch (e) {
      showToast(e.status === 409 ? 'A scan is already running. Please wait.' : e.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const evidenceFor = (rec) => {
    const keys = rec.payload_json?.keywords || rec.original_payload_json?.keywords || [];
    return keys.flatMap((k) => evidenceByKeyword[String(k).toLowerCase()] || []);
  };

  const openModal = (mode, rec) => { setModalError(null); setModal({ mode, rec, kind: 'rec' }); };

  // For an idea the dialog gets the same shape as a recommendation.
  const openIdeaModal = (mode, opp, name) => {
    const history = opp.decision_history || [];
    const original = history.length ? history[0].quantity_before : opp.recommendation_qty;
    setModalError(null);
    setModal({
      mode, kind: 'idea', opp,
      rec: { product_name: name, recommend_qty: opp.recommendation_qty, original_payload_json: { suggested_qty: original } },
    });
  };

  const submitDecision = async (payload) => {
    setBusy(true);
    setModalError(null);
    try {
      if (modal.kind === 'idea') {
        const call = { approve: trendsApi.ideaApprove, reject: trendsApi.ideaReject, ignore: trendsApi.ideaIgnore, edit: trendsApi.ideaEdit }[modal.mode];
        const updated = await call(modal.opp.opportunity_id, { ...payload, decided_by: decidedBy });
        setDetail((d) => ({ ...d, opportunities: d.opportunities.map((o) => (o.opportunity_id === updated.opportunity_id ? updated : o)) }));
      } else {
        const call = { approve: trendsApi.approve, reject: trendsApi.reject, ignore: trendsApi.ignore, edit: trendsApi.edit }[modal.mode];
        const updated = await call(modal.rec.recommend_id, { ...payload, decided_by: decidedBy });
        setDetail((d) => ({ ...d, recommendations: d.recommendations.map((r) => (r.recommend_id === updated.recommend_id ? updated : r)) }));
      }
      showToast(DONE_TEXT[modal.mode]);
      setModal(null);
    } catch (e) {
      setModalError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const run = detail?.run;
  const sources = detail?.sources || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Trend Analyzer</h2>
          <p className="text-sm text-slate-500 mt-1">Spots products that may sell more soon, and suggests what to do. You decide.</p>
          {run && (
            <p className="text-xs text-slate-500 mt-2">
              Last scan: {formatUtc(run.completed_at || run.started_at)} · <span className="capitalize">{run.status}</span>
            </p>
          )}
        </div>
        <button
          onClick={handleRun} disabled={running}
          className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 shadow-sm transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />
          {running ? 'Scanning… about 20 seconds' : 'Run agent now'}
        </button>
      </div>

      {/* Sources, honestly labelled */}
      {run && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {sources.map((s) => (
            <span key={s.source_id} title={s.query || ''} className={`px-3 py-1 rounded-full border font-medium ${s.status === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
              {SOURCE_LABELS[s.source_name] || s.source_name}: {s.status === 'ok' ? 'worked' : 'failed'}
            </span>
          ))}
          <span className="text-slate-500">Not connected yet: social media, weather.</span>
        </div>
      )}

      {loadError && (
        <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" /> <span>{loadError}</span>
        </div>
      )}

      {/* Tabs */}
      {(detail || tab === 'calendar') && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {TABS.map((t) => (
            <button
              key={t.id} onClick={() => setTab(t.id)}
              className={`text-left rounded-2xl border p-4 transition-colors ${tab === t.id ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}
            >
              <span className={`text-xs font-medium uppercase tracking-wide ${tab === t.id ? 'text-slate-300' : 'text-slate-500'}`}>{t.label}</span>
              <p className="text-2xl font-bold mt-1">{counts[t.id] ?? '📅'}</p>
            </button>
          ))}
        </div>
      )}

      {/* Cards */}
      {loading && <p className="text-sm text-slate-500">Loading…</p>}

      {tab === 'calendar' && <EventsCalendar showToast={showToast} />}

      {!loading && !detail && !loadError && tab !== 'calendar' && (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
          <TrendingUp className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-semibold text-slate-800 mt-3">No scan yet</p>
          <p className="text-sm text-slate-500 mt-1">Click “Run agent now” to look for trends.</p>
        </div>
      )}

      {detail && tab !== 'ideas' && tab !== 'calendar' && (
        visibleRecs.length === 0
          ? <p className="text-sm text-slate-500 bg-white rounded-2xl border border-slate-200 p-6">Nothing here.</p>
          : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {visibleRecs.map((r) => (
                <RecommendationCard key={r.recommend_id} rec={r} evidence={evidenceFor(r)} onAction={openModal} />
              ))}
            </div>
          )
      )}

      {detail && tab === 'ideas' && (
        ideas.length === 0
          ? <p className="text-sm text-slate-500 bg-white rounded-2xl border border-slate-200 p-6">No new product ideas in this scan.</p>
          : <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">{ideas.map((i) => <IdeaCard key={i.insights_id} insight={i} opportunity={ideaOpp(i)} onAction={openIdeaModal} />)}</div>
      )}

      {modal && (
        <DecisionModal
          key={`${modal.kind}-${modal.opp?.opportunity_id ?? modal.rec.recommend_id}-${modal.mode}`}
          mode={modal.mode} rec={modal.rec} busy={busy} error={modalError}
          onClose={() => setModal(null)} onSubmit={submitDecision}
        />
      )}
    </div>
  );
}

export default TrendsPage;