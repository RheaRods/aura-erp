import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ArrowDown, X, Plus, Trophy } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi, useMutation } from '../../hooks/useApi';
import { Card, Button, StatusBadge, LoadState, EmptyBlock, ErrorNote, Notice, Field, inputClass } from '../../components/ui';
import { inr, num, date } from '../../utils/format';
import CandidateEvidence, { FlagChips, ScorePill, ConfidenceBar } from '../../components/CandidateEvidence';
import { AiAnalysis, AiFlag, AiRecommendation } from '../../components/AiPanels';

/**
 * Vendor Ranking: pick a request → choose and order up to 3 suppliers (by hand,
 * from the scores, or from the AI) → save → manager approves once (creates the
 * rank #1 draft PO).
 */
export default function VendorRankingTab() {
  const requests = useApi(opts => procurementApi.listRequests({ status: 'pending', per_page: 100 }, opts), []);
  const pending = requests.data?.data ?? [];
  const [requestId, setRequestId] = useState('');

  useEffect(() => {
    if (!requestId && pending.length) setRequestId(pending[0].id);
  }, [pending, requestId]);

  const request = pending.find(r => r.id === requestId);

  return (
    <Card
      title="Vendor Ranking"
      subtitle="Pick and order the top 3 suppliers for a request, then approve the list once."
      actions={
        pending.length > 0 && (
          <select value={requestId} onChange={e => setRequestId(e.target.value)} className={`${inputClass} w-72`} aria-label="Request">
            {pending.map(r => (
              <option key={r.id} value={r.id}>
                {r.request_number} · {r.product?.product_name || r.product_name} · {num(r.quantity)}
              </option>
            ))}
          </select>
        )
      }
    >
      <LoadState
        loading={requests.loading}
        error={requests.error}
        offline={requests.offline}
        empty={pending.length === 0}
        emptyTitle="Nothing to rank"
        emptyText="Requests waiting for a top 3 show up here. Create one in the Requests tab."
      >
        {request && <RankingWorkspace key={request.id} request={request} onDone={requests.reload} />}
      </LoadState>
    </Card>
  );
}

function RankingWorkspace({ request, onDone }) {
  const data = useApi(opts => procurementApi.getCandidates(request.id, opts), [request.id]);
  const candidates = data.data?.candidates ?? [];
  const shortlist = data.data?.shortlist ?? [];
  const proposed = shortlist.filter(s => s.status === 'proposed');
  const suggested = data.data?.suggested_top3 ?? [];
  const suggestionFor = Object.fromEntries(suggested.map(s => [s.supplier_id, s]));
  const requestType = data.data?.request_type;
  const [openWhy, setOpenWhy] = useState(null);

  // Working pick: [{supplier_id, notes, unit_price}] in rank order
  const [picks, setPicks] = useState([]);
  const [fromAi, setFromAi] = useState(false);
  useEffect(() => {
    setFromAi(proposed.some(s => s.source === 'ai'));
    setRerun(null);
    setPicks(
      proposed.map(s => ({ supplier_id: s.supplier_id, notes: s.notes || '', unit_price: s.scores?.unit_price ?? '' })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data]);

  const byId = useMemo(() => Object.fromEntries(candidates.map(c => [c.supplier_id, c])), [candidates]);
  const save = useMutation((items, from_ai) => procurementApi.saveShortlist(request.id, { items, from_ai }));
  const approve = useMutation(body => procurementApi.approveShortlist(request.id, body));
  const reject = useMutation(body => procurementApi.rejectShortlist(request.id, body));
  const [comment, setComment] = useState('');
  const [done, setDone] = useState(null);

  // AI analysis: saved on the server, so it runs by itself only the first time.
  // The result is kept apart from `data`, so a run never resets an unsaved pick.
  const [rerun, setRerun] = useState(null);
  const ai = rerun || data.data?.ai || null;
  const analysisFor = Object.fromEntries((ai?.analysis ?? []).map(a => [a.supplier_id, a]));
  const analyse = useMutation(force => procurementApi.runAiAnalysis(request.id, { force }));
  const runAi = async force => {
    const res = await analyse.run(force);
    if (res) setRerun(res.ai);
  };
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !data.data || data.data.ai || !data.data.suggested_top3.length) return;
    autoRan.current = true;
    runAi(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data]);

  const savedMatches =
    proposed.length === picks.length &&
    proposed.every((s, i) => s.supplier_id === picks[i]?.supplier_id && String(s.notes || '') === String(picks[i].notes || '') &&
      String(s.scores?.unit_price ?? '') === String(picks[i].unit_price ?? ''));

  // Pre-fill the manual pick with the scored top 3. Still editable, still needs saving + approval.
  const applySuggested = () => {
    setFromAi(false);
    setPicks(
      suggested.map(s => ({
        supplier_id: s.supplier_id,
        unit_price: s.unit_price ?? '',
        notes: s.filled_in
          ? `Filled in (${s.skip_reasons.join(', ')}): score ${s.composite}, confidence ${Math.round(s.confidence * 100)}%. Manager decides.`
          : `Suggested: score ${s.composite}, confidence ${Math.round(s.confidence * 100)}%`,
      })),
    );
  };
  const applyAi = () => {
    setFromAi(true);
    setPicks(ai.picks.map(p => ({ supplier_id: p.supplier_id, unit_price: byId[p.supplier_id]?.quoted_price ?? '', notes: `AI: ${p.rationale}`.slice(0, 500) })));
  };
  const add = c => picks.length < 3 && setPicks(p => [...p, { supplier_id: c.supplier_id, notes: '', unit_price: c.quoted_price ?? '' }]);
  const remove = i => setPicks(p => p.filter((_, j) => j !== i));
  const move = (i, d) => setPicks(p => {
    const n = [...p];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    return n;
  });
  const setPick = (i, key, value) => setPicks(p => p.map((x, j) => (j === i ? { ...x, [key]: value } : x)));

  const onSave = async () => {
    const res = await save.run(picks.map((p, i) => ({
      supplier_id: p.supplier_id, rank: i + 1, notes: p.notes || null,
      unit_price: p.unit_price === '' ? null : Number(p.unit_price),
    })), fromAi);
    if (res) data.reload();
  };
  const onApprove = async () => {
    const res = await approve.run({ comment: comment || null });
    if (res) { setDone(res); onDone(); }
  };
  const onReject = async () => {
    const res = await reject.run({ comment });
    if (res) { setComment(''); data.reload(); }
  };

  if (done) {
    return (
      <div className="p-4">
        <Notice tone="green">Top 3 approved. Draft purchase order <b>{done.po_number}</b> was created for rank #1. Send it from the <b>Purchase Orders</b> tab.</Notice>
      </div>
    );
  }

  const rank1Price = Number(picks[0]?.unit_price || 0);
  const estimate = rank1Price * Number(request.quantity || 0);

  return (
    <div className="p-4 space-y-4">
      <div className="text-sm text-slate-600">
        <b className="text-slate-900">{request.product?.product_name || request.product_name}</b> · {num(request.quantity)} {request.product?.unit_of_measure || request.unit_of_measure || ''} ·
        needed by {date(request.required_date)} · <StatusBadge status={request.priority} />
      </div>

      {data.data?.excluded_supplier_ids?.length > 0 && (
        <Notice>Suppliers that declined or timed out on this request are excluded and can't be picked again.</Notice>
      )}
      {data.error && <ErrorNote>{data.error}</ErrorNote>}

      {suggested.length > 0 && (
        <AiRecommendation
          ai={ai}
          names={Object.fromEntries(candidates.map(c => [c.supplier_id, c.name]))}
          busy={analyse.busy}
          error={analyse.error}
          onRun={() => runAi(true)}
          onUse={applyAi}
        />
      )}

      <div className="grid lg:grid-cols-5 gap-4">
        {/* Candidates */}
        <div className="lg:col-span-3 border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span>{requestType === 'new_item' ? 'Suppliers whose catalogue matches, best score first' : 'Suppliers who delivered this product well come first, then alternatives by score'} (scored in code, no AI)</span>
            {requestType === 'new_item' && <StatusBadge tone="amber" label="New item · low confidence · manager review" />}
          </div>
          {data.loading && !candidates.length ? (
            <p className="p-4 text-sm text-slate-400">Loading…</p>
          ) : candidates.length === 0 ? (
            data.data?.needs_discovery
              ? <EmptyBlock title="No suppliers found – needs discovery" text="No supplier lists this item yet. Find distributors in the Vendor Discovery module, then come back." />
              : <EmptyBlock title="No suppliers yet" text="The shared suppliers list is empty. Suppliers are added in the Vendor Discovery module." />
          ) : (
            <div className="max-h-[32rem] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white z-10">
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                    <th className="px-3 py-2 font-medium">Supplier</th>
                    <th className="px-3 py-2 font-medium text-right">Price</th>
                    <th className="px-3 py-2 font-medium text-right">Score</th>
                    <th className="px-3 py-2 font-medium">Confidence</th>
                    <th className="px-3 py-2 font-medium">Flags</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {candidates.map(c => {
                    const picked = picks.some(p => p.supplier_id === c.supplier_id);
                    const open = openWhy === c.supplier_id;
                    const sug = suggestionFor[c.supplier_id];
                    return (
                      <React.Fragment key={c.supplier_id}>
                        <tr className={`border-b border-slate-100 align-top ${c.excluded ? 'opacity-40' : ''}`}>
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-900">
                              <span className="text-slate-400 mr-1">#{c.rank}</span>{c.name}
                              {sug && !sug.filled_in && <span className="ml-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">suggested</span>}
                              {sug?.filled_in && (
                                <span className="ml-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded" title="Doesn't meet the bar (confidence < 50% or a red flag); filled in so there are 3 to choose from">
                                  suggested · {sug.skip_reasons.join(', ')}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">
                              {c.city || '—'}{c.distance_km != null ? ` · ${c.distance_km} km` : ''} · {c.deliveries} orders{c.on_time_pct != null ? `, ${c.on_time_pct}% on time` : ''}
                            </div>
                            <RelationLine c={c} />
                            <button type="button" onClick={() => setOpenWhy(open ? null : c.supplier_id)} className="text-xs text-blue-700 hover:underline mt-0.5" aria-expanded={open}>
                              {open ? 'Hide why' : 'Why?'}
                            </button>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{c.quoted_price != null ? inr(c.quoted_price) : '—'}</td>
                          <td className="px-3 py-2 text-right"><ScorePill value={c.composite} /></td>
                          <td className="px-3 py-2"><ConfidenceBar value={c.confidence} /></td>
                          <td className="px-3 py-2"><FlagChips flags={c.flags} /><span className="block mt-1"><AiFlag analysis={analysisFor[c.supplier_id]} /></span></td>
                          <td className="px-3 py-2 text-right">
                            <Button disabled={picked || c.excluded || picks.length >= 3} onClick={() => add(c)} aria-label={`Add ${c.name}`}>
                              <Plus className="w-4 h-4" />
                            </Button>
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <td colSpan={6} className="px-3 py-3"><AiAnalysis analysis={analysisFor[c.supplier_id]} /><CandidateEvidence candidate={c} /></td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top 3 */}
        <div className="lg:col-span-2 border border-slate-200 rounded-lg">
          <div className="px-3 py-2 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-200 flex justify-between">
            <span>Your top 3</span>
            {proposed.length > 0 && <StatusBadge status="proposed" label="saved · awaiting approval" />}
          </div>
          {suggested.length > 0 && (
            <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                Suggested: {suggested.filter(s => !s.filled_in).map(s => byId[s.supplier_id]?.name?.split(' ')[0]).join(', ') || 'none qualify'}
                {suggested.some(s => s.filled_in) && (
                  <> · <span className="text-amber-700">filled in, manager decides: {suggested.filter(s => s.filled_in).map(s => `${byId[s.supplier_id]?.name?.split(' ')[0]} (${s.skip_reasons.join(', ')})`).join(', ')}</span></>
                )}
              </span>
              <Button onClick={applySuggested}>Use suggested top 3</Button>
            </div>
          )}
          {picks.length === 0 ? (
            <EmptyBlock icon={Trophy} title="No suppliers picked" text="Add up to 3 suppliers from the list, best first." />
          ) : (
            <ol className="divide-y divide-slate-100">
              {picks.map((p, i) => (
                <li key={p.supplier_id} className="p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400 w-6">#{i + 1}</span>
                    <span className="flex-1 text-sm font-medium text-slate-900">{byId[p.supplier_id]?.name || `Supplier ${p.supplier_id}`}</span>
                    <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" aria-label="Move up"><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" disabled={i === picks.length - 1} onClick={() => move(i, 1)} className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" aria-label="Move down"><ArrowDown className="w-4 h-4" /></button>
                    <button type="button" onClick={() => remove(i)} className="p-1 text-slate-400 hover:text-rose-600" aria-label="Remove"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="grid grid-cols-5 gap-2 pl-8">
                    <input type="number" min="0" step="0.01" value={p.unit_price} onChange={e => setPick(i, 'unit_price', e.target.value)} placeholder="Unit price ₹" className={`${inputClass} col-span-2`} aria-label="Unit price" />
                    <input value={p.notes} onChange={e => setPick(i, 'notes', e.target.value)} placeholder="Notes (optional)" className={`${inputClass} col-span-3`} aria-label="Notes" />
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className="p-3 border-t border-slate-200 space-y-3">
            {picks.length > 0 && (
              <p className="text-xs text-slate-500">Rank #1 estimate: <b className="text-slate-900">{inr(estimate)}</b> ({num(request.quantity)} × {inr(rank1Price)})</p>
            )}
            {save.error && <ErrorNote>{save.error}</ErrorNote>}
            <Button variant="primary" busy={save.busy} disabled={picks.length === 0 || savedMatches} onClick={onSave} className="w-full">
              {savedMatches && proposed.length ? 'Saved' : 'Save top 3'}
            </Button>

            {proposed.length > 0 && savedMatches && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <Field label="Manager decision comment" hint="Required to reject; optional to approve.">
                  <input value={comment} onChange={e => setComment(e.target.value)} className={inputClass} />
                </Field>
                {(approve.error || reject.error) && <ErrorNote>{approve.error || reject.error}</ErrorNote>}
                <div className="flex gap-2">
                  <Button variant="success" busy={approve.busy} onClick={onApprove} className="flex-1">Approve top 3</Button>
                  <Button variant="danger" busy={reject.busy} disabled={comment.trim().length < 3} onClick={onReject} className="flex-1">Reject</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** How this supplier relates to the requested product. */
function RelationLine({ c }) {
  const i = c.evidence?.inputs || {};
  if (c.relation === 'supplied_before') {
    const late = i.product_orders - i.product_on_time;
    return (
      <div className="text-xs text-slate-700">
        Supplied this {i.product_orders}×: {late ? `${late} late` : 'all on time'}{i.product_issues ? `, ${i.product_issues} with quality issues` : ''} · last {date(i.product_last_order)}
      </div>
    );
  }
  if (c.relation === 'lists_product') return <div className="text-xs text-blue-700">Alternative: lists this product, never ordered from them</div>;
  if (c.relation === 'catalogue_match') {
    const how = { name: 'Lists this item', size: 'Lists it in another size', category: 'Sells this category' }[i.matched_on];
    return <div className="text-xs text-slate-700">{how}{i.matched_product ? `: ${i.matched_product}` : ''}</div>;
  }
  return <div className="text-xs text-slate-400">Doesn't list this product</div>;
}
