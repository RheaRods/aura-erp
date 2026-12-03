import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUp, ArrowDown, X, Plus, ChevronDown } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi, useMutation } from '../../hooks/useApi';
import { Button, StatusBadge, LoadState, EmptyBlock, ErrorNote, Notice } from '../../components/ui';
import { PageHead } from '../../components/board';
import { inr, num, date, dueText } from '../../utils/format';
import CandidateEvidence, { FlagChips, ScoreBox, ConfidenceBar } from '../../components/CandidateEvidence';
import { AiAnalysis, AiFlag, AiRecommendation } from '../../components/AiPanels';

/**
 * Vendor Ranking: pick a request → choose and order up to 3 suppliers (by hand,
 * from the scores, or from the AI) → save → manager approves once (creates the
 * rank #1 draft PO).
 */
export default function VendorRankingTab({ goTo, focusId }) {
  const requests = useApi(opts => procurementApi.listRequests({ status: 'pending', per_page: 100 }, opts), []);
  const pending = requests.data?.data ?? [];
  const [done, setDone] = useState(null); // the approval that was just given
  const [requestId, setRequestId] = useState(focusId || '');

  useEffect(() => {
    if (!pending.some(r => r.id === requestId) && pending.length && !done) setRequestId(pending[0].id);
  }, [pending, requestId, done]);

  const request = pending.find(r => r.id === requestId);


  return (
    <>
      <PageHead
        title="Vendor Ranking"
        subtitle="Choose the best 3 suppliers, then approve them once."
        actions={
          pending.length > 0 && (
            <label className="relative">
              <span className="sr-only">Request</span>
              <select
                value={requestId}
                onChange={e => { setDone(null); setRequestId(e.target.value); }}
                className="lbl appearance-none w-80 max-w-full pl-4 pr-11 py-4 text-sm bg-white border border-slate-900 cursor-pointer hover:bg-yellow-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {pending.map(r => (
                  <option key={r.id} value={r.id}>
                    {r.request_number} · {r.product?.product_name || r.product_name} · {num(r.quantity)}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            </label>
          )
        }
      />
      {done ? (
        <div className="border border-slate-900 bg-white">
          <div className="p-6 md:p-10">
            <StatusBadge tone="green" label={done.po_number} />
            <h2 className="disp mt-4 text-6xl md:text-7xl">Top 3 approved</h2>
            <p className="mt-4 text-lg">The draft order for your number 1 supplier is ready.</p>
          </div>
          <div className="flex flex-wrap border-t border-slate-900">
            <Button variant="primary" onClick={() => goTo('orders')} className="flex-1 py-5 !border-0">Go and send it</Button>
            {pending.length > 0 && <Button onClick={() => setDone(null)} className="flex-1 py-5 !border-0">Rank the next request</Button>}
          </div>
        </div>
      ) : (
        <div className={request ? '' : 'bg-white border border-slate-900'}>
          <LoadState
            loading={requests.loading}
            error={requests.error}
            offline={requests.offline}
            empty={pending.length === 0}
            emptyTitle="Nothing to rank"
            emptyText="Requests waiting for a top 3 show up here. Create one in the Requests tab."
          >
            {request && <RankingWorkspace key={request.id} request={request} onDone={res => { setDone(res); requests.reload(); }} />}
          </LoadState>
        </div>
      )}
    </>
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

  // AI analysis: a saved one is shown right away; a new one only runs on request.
  // The result is kept apart from `data`, so a run never resets an unsaved pick.
  const [rerun, setRerun] = useState(null);
  const ai = rerun || data.data?.ai || null;
  const analysisFor = Object.fromEntries((ai?.analysis ?? []).map(a => [a.supplier_id, a]));
  const analyse = useMutation(force => procurementApi.runAiAnalysis(request.id, { force }));
  const runAi = async force => {
    const res = await analyse.run(force);
    if (res) setRerun(res.ai);
  };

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
    if (res) onDone(res);
  };
  const onReject = async () => {
    const res = await reject.run({ comment });
    if (res) { setComment(''); data.reload(); }
  };

  const rank1Price = Number(picks[0]?.unit_price || 0);
  const estimate = rank1Price * Number(request.quantity || 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr] gap-px bg-slate-900 border border-slate-900">
        <div className="col-span-3 lg:col-span-1 bg-white p-4"><p className="lbl text-xs text-slate-600">{request.request_number}</p><p className="disp mt-1 text-3xl">{request.product?.product_name || request.product_name}</p></div>
        <Fact label="Quantity">{num(request.quantity)} {request.product?.unit_of_measure || request.unit_of_measure || ''}</Fact>
        <Fact label={`Needed ${dueText(request.required_date)}`}>{date(request.required_date)}</Fact>
        <Fact label="Priority"><StatusBadge status={request.priority} /></Fact>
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
          onRun={() => runAi(Boolean(ai))}
          onUse={applyAi}
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_24rem] gap-6 items-start">
        {/* Candidates */}
        <section aria-label="Suppliers to choose from" className="border border-slate-900 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-slate-900">
            <div>
              <h2 className="disp text-2xl">Suppliers to choose from</h2>
              <p className="text-sm text-slate-600">{requestType === 'new_item' ? 'Best catalogue match first.' : 'Good past deliveries of this product first, then by score.'} Scores are calculated, not AI.</p>
            </div>
            {requestType === 'new_item' && <StatusBadge tone="amber" label="New item · low confidence · manager review" />}
          </div>
          {data.loading && !candidates.length ? (
            <LoadState loading empty />
          ) : candidates.length === 0 ? (
            <div className="bg-white">
              {data.data?.needs_discovery
                ? <EmptyBlock title="No suppliers found – needs discovery" text="No supplier lists this item yet. Find distributors in the Vendor Discovery module, then come back." />
                : <EmptyBlock title="No suppliers yet" text="The shared suppliers list is empty. Suppliers are added in the Vendor Discovery module." />}
            </div>
          ) : (
            <ul>
              {candidates.map(c => {
                const at = picks.findIndex(p => p.supplier_id === c.supplier_id);
                const open = openWhy === c.supplier_id;
                const sug = suggestionFor[c.supplier_id];
                return (
                  <li key={c.supplier_id} className={`p-4 border-b border-slate-900 last:border-b-0 ${at >= 0 ? 'bg-slate-100' : ''} ${c.excluded ? 'opacity-50' : ''}`}>
                    <div className="flex flex-wrap sm:flex-nowrap items-start gap-x-4 gap-y-3">
                      <ScoreBox value={c.composite} />
                      <div className="flex-1 basis-[calc(100%-4.5rem)] sm:basis-0 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="disp text-2xl mr-1">{c.name}</span>
                          {sug && !sug.filled_in && <StatusBadge tone="violet" label="suggested" />}
                          {sug?.filled_in && <span title="Doesn't meet the bar (confidence < 50% or a red flag); filled in so there are 3 to choose from"><StatusBadge tone="amber" label={`suggested · ${sug.skip_reasons.join(', ')}`} /></span>}
                        </div>
                        <p className="mt-0.5 text-sm text-slate-600">
                          {c.city || 'No city'}{c.distance_km != null ? `, ${c.distance_km} km` : ''} · {c.deliveries} {c.deliveries === 1 ? 'order' : 'orders'}{c.on_time_pct != null ? `, ${c.on_time_pct}% on time` : ''}
                        </p>
                        <RelationLine c={c} />
                        <div className="mt-2 flex flex-wrap items-center gap-1.5"><FlagChips flags={c.flags} /><AiFlag analysis={analysisFor[c.supplier_id]} /></div>
                      </div>
                      <div className="flex w-full sm:w-auto sm:flex-col items-center sm:items-end justify-between gap-1.5">
                        <span className="disp text-2xl">{c.quoted_price != null ? inr(c.quoted_price) : 'No price'}</span>
                        <ConfidenceBar value={c.confidence} />
                        <Button
                          variant={at >= 0 ? 'secondary' : 'primary'}
                          disabled={at >= 0 || c.excluded || picks.length >= 3}
                          onClick={() => add(c)}
                          aria-label={`Add ${c.name}`}
                          className="mt-1 !px-3 !py-1.5"
                        >
                          {at >= 0 ? <>No. {at + 1}</> : <><Plus className="w-4 h-4" /> Add</>}
                        </Button>
                      </div>
                    </div>
                    <button type="button" onClick={() => setOpenWhy(open ? null : c.supplier_id)} className="mt-1 sm:ml-[4.5rem] inline-flex items-center gap-1 text-sm font-semibold underline underline-offset-4 hover:text-blue-600" aria-expanded={open}>
                      {open ? 'Hide the reasons' : 'Why this score?'} <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <div className="mt-3 border border-slate-900 bg-white p-4"><AiAnalysis analysis={analysisFor[c.supplier_id]} /><CandidateEvidence candidate={c} /></div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Top 3 */}
        <section className="bg-slate-900 text-white p-5 xl:sticky xl:top-20" aria-label="Your top 3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="disp text-4xl">Your top 3</h2>
            {proposed.length > 0 && <StatusBadge status="proposed" label="saved, needs approval" />}
          </div>

          {suggested.length > 0 && (
            <div className="mt-4 text-sm">
              <p className="text-slate-300">
                Suggested: {suggested.filter(s => !s.filled_in).map(s => byId[s.supplier_id]?.name?.split(' ')[0]).join(', ') || 'none qualify'}
                {suggested.some(s => s.filled_in) && (
                  <span className="block text-yellow-300">Filled in, manager decides: {suggested.filter(s => s.filled_in).map(s => `${byId[s.supplier_id]?.name?.split(' ')[0]} (${s.skip_reasons.join(', ')})`).join(', ')}</span>
                )}
              </p>
              <Button variant="onDark" onClick={applySuggested} className="mt-2.5 w-full">Use suggested top 3</Button>
            </div>
          )}

          <ol className="mt-5 border-t border-slate-600">
            {[0, 1, 2].map(i => {
              const p = picks[i];
              return (
                <li key={p?.supplier_id ?? `empty-${i}`} className="flex gap-4 py-4 border-b border-slate-600">
                  <span className={`disp w-9 text-6xl ${p ? 'text-yellow-300' : 'text-slate-600'}`}>{i + 1}</span>
                  {p ? (
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-1">
                        <span className="flex-1 min-w-0 font-bold leading-tight pt-1">{byId[p.supplier_id]?.name || `Supplier ${p.supplier_id}`}</span>
                        <IconButton disabled={i === 0} onClick={() => move(i, -1)} label="Move up"><ArrowUp className="w-4 h-4" /></IconButton>
                        <IconButton disabled={i === picks.length - 1} onClick={() => move(i, 1)} label="Move down"><ArrowDown className="w-4 h-4" /></IconButton>
                        <IconButton onClick={() => remove(i)} label="Remove"><X className="w-4 h-4" /></IconButton>
                      </div>
                      <div className="grid grid-cols-5 gap-2 mt-2">
                        <input type="number" min="0" step="0.01" value={p.unit_price} onChange={e => setPick(i, 'unit_price', e.target.value)} placeholder="Price ₹" className={`${darkInput} col-span-2`} aria-label="Unit price" />
                        <input value={p.notes} onChange={e => setPick(i, 'notes', e.target.value)} placeholder="Notes (optional)" className={`${darkInput} col-span-3`} aria-label="Notes" />
                      </div>
                    </div>
                  ) : (
                    <span className="self-center text-sm text-slate-300">{i === picks.length ? 'Add a supplier from the list' : 'Empty'}</span>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-4 space-y-3">
            {picks.length > 0 && (
              <div className="flex items-end justify-between gap-3 px-1">
                <span className="text-sm text-slate-300">If number 1 says yes<span className="block">{num(request.quantity)} × {inr(rank1Price)}</span></span>
                <b className="disp text-4xl">{inr(estimate)}</b>
              </div>
            )}
            {save.error && <ErrorNote>{save.error}</ErrorNote>}
            <Button variant="primary" busy={save.busy} disabled={picks.length === 0 || savedMatches} onClick={onSave} className="w-full py-4 !border-white">
              {savedMatches && proposed.length ? 'Saved' : 'Save top 3'}
            </Button>

            {proposed.length > 0 && savedMatches && (
              <div className="pt-4 border-t border-white/15 space-y-3">
                <label className="block">
                  <span className="lbl block text-[13px] mb-1.5">Manager's comment</span>
                  <input value={comment} onChange={e => setComment(e.target.value)} className={darkInput} />
                  <span className="block text-xs text-slate-300 mt-1">Needed to reject, optional to approve.</span>
                </label>
                {(approve.error || reject.error) && <ErrorNote>{approve.error || reject.error}</ErrorNote>}
                <div className="flex gap-2">
                  <Button variant="primary" busy={approve.busy} onClick={onApprove} className="flex-1 !bg-yellow-300 !text-slate-900 hover:!bg-white">Approve top 3</Button>
                  <Button variant="onDark" busy={reject.busy} disabled={comment.trim().length < 3} onClick={onReject}>Reject</Button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

const darkInput = 'w-full min-w-0 px-2.5 py-2 text-sm bg-transparent border border-slate-400 text-white placeholder:text-slate-300 focus:outline-none focus:border-yellow-300 focus:ring-1 focus:ring-yellow-300';

function Fact({ label, children }) {
  return <div className="bg-white p-3 sm:p-4 min-w-0"><p className="lbl text-xs text-slate-600">{label}</p><div className="mt-1 sm:text-lg font-bold tabular-nums">{children}</div></div>;
}

function IconButton({ label, children, ...props }) {
  return <button type="button" aria-label={label} title={label} {...props} className="grid place-items-center w-7 h-7 text-slate-300 hover:bg-white hover:text-slate-900 disabled:opacity-30">{children}</button>;
}

/** How this supplier relates to the requested product. */
function RelationLine({ c }) {
  const i = c.evidence?.inputs || {};
  if (c.relation === 'supplied_before') {
    const late = i.product_orders - i.product_on_time;
    return (
      <div className="text-sm text-slate-700">
        Supplied this {i.product_orders}×: {late ? `${late} late` : 'all on time'}{i.product_issues ? `, ${i.product_issues} with quality issues` : ''} · last {date(i.product_last_order)}
      </div>
    );
  }
  if (c.relation === 'lists_product') return <div className="text-sm text-blue-700">Alternative: lists this product, never ordered from them</div>;
  if (c.relation === 'catalogue_match') {
    const how = { name: 'Lists this item', size: 'Lists it in another size', category: 'Sells this category' }[i.matched_on];
    return <div className="text-sm text-slate-700">{how}{i.matched_product ? `: ${i.matched_product}` : ''}</div>;
  }
  return <div className="text-xs text-slate-600">Doesn't list this product</div>;
}
