import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUp, ArrowDown, X, Plus, Check, Trophy, MapPin, ChevronDown } from 'lucide-react';
import procurementApi from '../../api/procurementApi';
import { useApi, useMutation } from '../../hooks/useApi';
import { Button, StatusBadge, LoadState, ErrorNote, Notice } from '../../components/ui';
import { Avatar, PageHead } from '../../components/board';
import { inr, num, date, dueText } from '../../utils/format';
import CandidateEvidence, { FlagChips, ScoreRing, ConfidenceBar } from '../../components/CandidateEvidence';
import AddSupplierDrawer from '../../components/AddSupplierDrawer';
import NoSellerYet from '../../components/NoSellerYet';
import PriceCompare from '../../components/PriceCompare';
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
        subtitle="Put the best 3 suppliers on the podium, then approve them once."
        actions={
          pending.length > 0 && (
            <label className="relative">
              <span className="sr-only">Request</span>
              <select
                value={requestId}
                onChange={e => { setDone(null); setRequestId(e.target.value); }}
                className="appearance-none w-72 max-w-full pl-5 pr-11 py-3 text-sm font-semibold rounded-full bg-white border border-transparent cursor-pointer focus:outline-none focus:border-iris-500 focus:ring-4 focus:ring-iris-100"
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
        <div className="rise rounded-[30px] bg-gradient-to-br from-[#5b50d3] to-[#6a5fdb] text-white px-6 py-12 text-center">
          <span className="grid place-items-center w-16 h-16 mx-auto rounded-[22px] bg-white text-iris-600"><Check className="w-8 h-8" /></span>
          <h2 className="mt-5 text-2xl font-bold">Top 3 approved</h2>
          <p className="mt-1 text-white/90">Draft order <b>{done.po_number}</b> is ready for your number 1 supplier.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button variant="white" onClick={() => goTo('orders')}>Go and send it</Button>
            {pending.length > 0 && <Button variant="glass" onClick={() => setDone(null)}>Rank the next request</Button>}
          </div>
        </div>
      ) : (
        <div className={request ? '' : 'rounded-[26px] bg-white'}>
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

  // Suppliers picked by hand aren't always candidates, so their names come from the pick itself.
  const [byHand, setByHand] = useState({});
  const [created, setCreated] = useState(0); // new suppliers typed in: the list below loads again
  const [adding, setAdding] = useState(null); // null = closed, {} = open, { supplier } = open with that one chosen
  const byId = useMemo(() => ({
    ...Object.fromEntries(shortlist.filter(s => s.supplier).map(s => [s.supplier_id, s.supplier])),
    ...byHand,
    ...Object.fromEntries(candidates.map(c => [c.supplier_id, c])),
  }), [candidates, shortlist, byHand]);
  const sellers = candidates.filter(c => c.relation !== 'none');
  const noSeller = Boolean(data.data) && !sellers.some(c => !c.excluded);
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
  const addByHand = (supplier, price) => {
    setByHand(m => ({ ...m, [supplier.supplier_id]: supplier }));
    setPicks(p => [...p, { supplier_id: supplier.supplier_id, notes: '', unit_price: price }]);
    setAdding(null);
  };
  // From the prices they sent: add them, or put the new price on the one already picked.
  const pickOffer = (supplier, price) => {
    const at = picks.findIndex(p => p.supplier_id === supplier.supplier_id);
    if (at >= 0) setPick(at, 'unit_price', price);
    else addByHand(supplier, price);
  };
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
    <div className="space-y-4">
      <div className="rise flex flex-wrap items-center gap-x-8 gap-y-3 rounded-[26px] bg-white px-5 py-4">
        <div className="flex items-center gap-3 min-w-0 flex-1 basis-64">
          <Avatar name={request.product?.product_name || request.product_name} size="w-12 h-12 text-base" />
          <div className="min-w-0"><p className="text-lg font-bold leading-snug">{request.product?.product_name || request.product_name}</p><p className="text-sm text-ink-500">{request.request_number}</p></div>
        </div>
        <Fact label="Quantity">{num(request.quantity)} {request.product?.unit_of_measure || request.unit_of_measure || ''}</Fact>
        <Fact label={`Needed ${dueText(request.required_date)}`}>{date(request.required_date)}</Fact>
        <Fact label="Priority"><StatusBadge status={request.priority} /></Fact>
      </div>

      {data.data?.excluded_supplier_ids?.length > 0 && (
        <Notice>Suppliers that said no, didn't answer in time or never delivered can't be picked again for this request.</Notice>
      )}
      {data.error && <ErrorNote>{data.error}</ErrorNote>}

      <PriceCompare
        request={request}
        productName={request.product?.product_name || request.product_name}
        unit={request.product?.unit_of_measure || request.unit_of_measure}
        sellers={sellers}
        suggestedIds={suggested.map(s => s.supplier_id)}
        excludedIds={data.data?.excluded_supplier_ids ?? []}
        picks={picks}
        ready={Boolean(data.data)}
        onPick={pickOffer}
        onNewPrice={() => savedMatches && data.reload()} // not while a pick is unsaved: loading would reset it
      />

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

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_24rem] gap-4 items-start">
        {/* Candidates */}
        {noSeller ? (
          <NoSellerYet
            key={created}
            productName={request.product?.product_name || request.product_name}
            allSaidNo={sellers.length > 0}
            excludedIds={data.data.excluded_supplier_ids ?? []}
            pickedIds={picks.map(p => p.supplier_id)}
            onAdd={supplier => setAdding({ supplier })}
          />
        ) : (
        <section aria-label="Suppliers to choose from">
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-3 pt-1">
            <div>
              <h2 className="text-lg font-bold">Suppliers to choose from</h2>
              <p className="text-sm text-ink-500">They sell this, or something like it. The best one is on top.</p>
            </div>
            <Button onClick={() => setAdding({})} disabled={!data.data || picks.length >= 3}><Plus className="w-4 h-4" /> Add by yourself</Button>
          </div>
          {data.loading && !candidates.length ? (
            <div className="rounded-[26px] bg-white"><LoadState loading empty /></div>
          ) : (
            <ul className="space-y-2.5">
              {sellers.map(c => {
                const at = picks.findIndex(p => p.supplier_id === c.supplier_id);
                const open = openWhy === c.supplier_id;
                const sug = suggestionFor[c.supplier_id];
                return (
                  <li key={c.supplier_id} className={`rounded-[24px] bg-white p-4 border ${at >= 0 ? 'border-iris-400' : 'border-transparent'} ${c.excluded ? 'opacity-50' : ''}`}>
                    <div className="flex flex-wrap sm:flex-nowrap items-start gap-x-4 gap-y-3">
                      <ScoreRing value={c.composite} />
                      <div className="flex-1 basis-[calc(100%-4.5rem)] sm:basis-0 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-[17px] font-bold">{c.name}</span>
                          {sug && !sug.filled_in && <StatusBadge tone="violet" label="suggested" />}
                          {sug?.filled_in && <span title="Doesn't meet the bar (confidence < 50% or a red flag); filled in so there are 3 to choose from"><StatusBadge tone="amber" label={`suggested · ${sug.skip_reasons.join(', ')}`} /></span>}
                        </div>
                        <p className="flex flex-wrap items-center gap-x-1 text-sm text-ink-500">
                          <MapPin className="w-3.5 h-3.5" />{c.city || 'No city'}{c.distance_km != null ? `, ${c.distance_km} km` : ''} · {c.deliveries} {c.deliveries === 1 ? 'order' : 'orders'}{c.on_time_pct != null ? `, ${c.on_time_pct}% on time` : ''}
                        </p>
                        <RelationLine c={c} />
                        <div className="mt-2 flex flex-wrap items-center gap-1.5"><FlagChips flags={c.flags} /><AiFlag analysis={analysisFor[c.supplier_id]} /></div>
                      </div>
                      <div className="flex w-full sm:w-auto sm:flex-col items-center sm:items-end justify-between gap-1.5">
                        <span className="text-lg font-bold tabular-nums">{c.quoted_price != null ? inr(c.quoted_price) : 'No price'}</span>
                        <ConfidenceBar value={c.confidence} />
                        <Button
                          variant={at >= 0 ? 'secondary' : 'primary'}
                          disabled={at >= 0 || c.excluded || picks.length >= 3}
                          onClick={() => add(c)}
                          aria-label={`Add ${c.name}`}
                          className="mt-1 !px-3 !py-1.5"
                        >
                          {at >= 0 ? <>Number {at + 1}</> : <><Plus className="w-4 h-4" /> Add</>}
                        </Button>
                      </div>
                    </div>
                    <button type="button" onClick={() => setOpenWhy(open ? null : c.supplier_id)} className="mt-1 sm:ml-[4.5rem] inline-flex items-center gap-1 text-sm font-semibold text-iris-700 hover:underline" aria-expanded={open}>
                      {open ? 'Hide the reasons' : 'Why this score?'} <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <div className="mt-3 rounded-[20px] bg-ink-50 p-4"><AiAnalysis analysis={analysisFor[c.supplier_id]} /><CandidateEvidence candidate={c} /></div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        )}

        {/* Top 3 */}
        <section className="rounded-[30px] bg-ink-900 text-white p-5 xl:sticky xl:top-20" aria-label="Your top 3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Your top 3</h2>
            {proposed.length > 0 && <StatusBadge dark status="proposed" label="saved, needs approval" />}
          </div>
          <Podium picks={picks} byId={byId} />
          {picks.length < 3 && (
            <p className="mt-3 text-sm text-ink-300">{picks.length ? 'One is enough. Add more as a backup, in case number 1 says no.' : 'Add 1 to 3 suppliers. Number 1 gets the order.'}</p>
          )}

          {suggested.length > 0 && (
            <div className="mt-4 rounded-[20px] bg-white/[0.06] p-3.5 text-sm">
              <p className="text-ink-300">
                Suggested: {suggested.filter(s => !s.filled_in).map(s => byId[s.supplier_id]?.name?.split(' ')[0]).join(', ') || 'none qualify'}
                {suggested.some(s => s.filled_in) && (
                  <span className="block text-amber-300">Filled in, manager decides: {suggested.filter(s => s.filled_in).map(s => `${byId[s.supplier_id]?.name?.split(' ')[0]} (${s.skip_reasons.join(', ')})`).join(', ')}</span>
                )}
              </p>
              <Button variant="glass" onClick={applySuggested} className="mt-2.5 w-full">Use suggested top 3</Button>
            </div>
          )}

          {picks.length > 0 && (
            <ol className="mt-4 space-y-2">
              {picks.map((p, i) => (
                <li key={p.supplier_id} className="rounded-[20px] bg-white/[0.06] p-3">
                  <div className="flex items-center gap-1">
                    <span className="flex-1 min-w-0 truncate font-semibold">{i + 1}. {byId[p.supplier_id]?.name || `Supplier ${p.supplier_id}`}</span>
                    <IconButton disabled={i === 0} onClick={() => move(i, -1)} label="Move up"><ArrowUp className="w-4 h-4" /></IconButton>
                    <IconButton disabled={i === picks.length - 1} onClick={() => move(i, 1)} label="Move down"><ArrowDown className="w-4 h-4" /></IconButton>
                    <IconButton onClick={() => remove(i)} label="Remove"><X className="w-4 h-4" /></IconButton>
                  </div>
                  <div className="grid grid-cols-5 gap-2 mt-2">
                    <input type="number" min="0" step="0.01" value={p.unit_price} onChange={e => setPick(i, 'unit_price', e.target.value)} placeholder="Price ₹" className={`${darkInput} col-span-2`} aria-label="Unit price" />
                    <input value={p.notes} onChange={e => setPick(i, 'notes', e.target.value)} placeholder="Notes (optional)" className={`${darkInput} col-span-3`} aria-label="Notes" />
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="mt-4 space-y-3">
            {picks.length > 0 && (
              <div className="flex items-end justify-between gap-3 px-1">
                <span className="text-sm text-ink-300">If number 1 says yes<span className="block">{num(request.quantity)} × {inr(rank1Price)}</span></span>
                <b className="text-2xl tabular-nums">{inr(estimate)}</b>
              </div>
            )}
            {save.error && <ErrorNote>{save.error}</ErrorNote>}
            <Button variant="primary" busy={save.busy} disabled={picks.length === 0 || savedMatches} onClick={onSave} className="w-full py-3">
              {savedMatches && proposed.length ? 'Saved' : 'Save top 3'}
            </Button>

            {proposed.length > 0 && savedMatches && (
              <div className="pt-4 border-t border-white/15 space-y-3">
                <label className="block">
                  <span className="block text-[13px] font-semibold mb-1.5">Manager's comment</span>
                  <input value={comment} onChange={e => setComment(e.target.value)} className={darkInput} />
                  <span className="block text-xs text-ink-300 mt-1">Needed to reject, optional to approve.</span>
                </label>
                {(approve.error || reject.error) && <ErrorNote>{approve.error || reject.error}</ErrorNote>}
                <div className="flex gap-2">
                  <Button variant="white" busy={approve.busy} onClick={onApprove} className="flex-1">Approve top 3</Button>
                  <Button variant="glass" busy={reject.busy} disabled={comment.trim().length < 3} onClick={onReject}>Reject</Button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <AddSupplierDrawer
        open={adding !== null}
        initial={adding?.supplier}
        productName={request.product?.product_name || request.product_name}
        quantity={request.quantity}
        unit={request.product?.unit_of_measure || request.unit_of_measure}
        excludedIds={data.data?.excluded_supplier_ids ?? []}
        pickedIds={picks.map(p => p.supplier_id)}
        onClose={() => setAdding(null)}
        onAdd={addByHand}
        onCreated={() => setCreated(n => n + 1)}
      />
    </div>
  );
}

const darkInput = 'w-full min-w-0 px-3 py-2 text-sm rounded-xl bg-white/10 border border-white/15 text-white placeholder:text-ink-300 focus:outline-none focus:border-iris-300 focus:ring-2 focus:ring-iris-500';

function Fact({ label, children }) {
  return <div><div className="font-bold tabular-nums">{children}</div><div className="text-[13px] text-ink-500">{label}</div></div>;
}

function IconButton({ label, children, ...props }) {
  return <button type="button" aria-label={label} title={label} {...props} className="grid place-items-center w-8 h-8 rounded-full text-ink-300 hover:text-white hover:bg-white/10 disabled:opacity-30">{children}</button>;
}

/** The picks as a podium: second, first, third. */
function Podium({ picks, byId }) {
  const places = [
    { i: 1, height: 'h-14', box: 'bg-iris-400/70' },
    { i: 0, height: 'h-20', box: 'bg-gradient-to-b from-iris-400 to-iris-600' },
    { i: 2, height: 'h-10', box: 'bg-iris-300/40' },
  ];
  return (
    <div className="mt-4 grid grid-cols-3 items-end gap-2" aria-hidden="true">
      {places.map(({ i, height, box }) => {
        const name = picks[i] && (byId[picks[i].supplier_id]?.name || 'Supplier');
        return (
          <div key={i} className="min-w-0 text-center">
            <div key={name || 'none'} className="rise">
              {name
                ? <span className="inline-block"><Avatar name={name} size="w-12 h-12 text-base" /></span>
                : <span className="grid place-items-center w-12 h-12 mx-auto rounded-2xl border border-dashed border-ink-400 text-ink-400"><Trophy className="w-5 h-5" /></span>}
              <p className={`mt-1.5 text-xs truncate ${name ? 'font-semibold' : 'text-ink-300'}`}>{name ? name.split(' ')[0] : 'Empty'}</p>
            </div>
            <div className={`mt-2 grid place-items-center rounded-t-2xl text-2xl font-bold ${height} ${box}`}>{i + 1}</div>
          </div>
        );
      })}
    </div>
  );
}

/** How this supplier relates to the requested product. */
function RelationLine({ c }) {
  const i = c.evidence?.inputs || {};
  if (c.relation === 'supplied_before') {
    const late = i.product_orders - i.product_on_time;
    return (
      <div className="text-sm text-ink-700">
        Supplied this {i.product_orders}×: {late ? `${late} late` : 'all on time'}{i.product_issues ? `, ${i.product_issues} with quality issues` : ''} · last {date(i.product_last_order)}
      </div>
    );
  }
  if (c.relation === 'lists_product') return <div className="text-sm text-iris-700">Sells this, but you never bought it from them</div>;
  if (c.relation === 'catalogue_match') {
    const how = { name: 'Sells this', size: 'Sells it in another size', category: 'Sells similar things' }[i.matched_on];
    return <div className="text-sm text-ink-700">{how}{i.matched_product ? `: ${i.matched_product}` : ''}</div>;
  }
  return null;
}
