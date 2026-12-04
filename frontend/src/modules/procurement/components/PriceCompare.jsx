import React, { useEffect, useRef, useState } from 'react';
import { MailQuestion, Plus } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useApi } from '../hooks/useApi';
import { Button, ErrorNote, Notice, StatusBadge } from './ui';
import { Avatar } from './board';
import AskPricesDrawer from './AskPricesDrawer';
import { daysUntil, inr, num, shortDate } from '../utils/format';

const ORDER = { answered: 0, waiting: 1, declined: 2 };

/** Vendor Ranking: ask several suppliers for a price, and see their answers next to each other. */
export default function PriceCompare({ request, productName, unit, sellers, suggestedIds, excludedIds, picks, ready, onPick, onNewPrice }) {
  const prices = useApi(opts => procurementApi.getPrices(request.id, opts), [request.id], { live: d => d.data.some(a => a.status === 'waiting') });
  const [asking, setAsking] = useState(null); // null = closed, else the supplier ids it starts with
  const [result, setResult] = useState(null); // who was just asked
  const answers = prices.data?.data ?? [];

  // A new price changes the scores below too.
  const seen = useRef(null);
  const key = prices.data && JSON.stringify(answers.map(a => [a.supplier_id, a.net_price]));
  useEffect(() => {
    if (key && seen.current && seen.current !== key) onNewPrice();
    if (key) seen.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const offers = answers.filter(a => a.status === 'answered');
  const cheapest = Math.min(...offers.map(a => a.net_price));
  const fastest = offers.map(a => a.delivery_date).sort()[0];
  const only = list => list.length === 1 && offers.length > 1; // a tie, or a single offer, has no winner
  const isCheapest = a => a.net_price === cheapest && only(offers.filter(o => o.net_price === cheapest));
  const isFastest = a => a.delivery_date === fastest && only(offers.filter(o => o.delivery_date === fastest));
  const needed = request.required_date?.slice(0, 10);
  const sorted = [...answers].sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.net_price ?? 0) - (b.net_price ?? 0));
  const waiting = answers.filter(a => a.status === 'waiting').length;

  const askButton = (variant, label) => (
    <Button variant={variant} disabled={!ready || !prices.data} onClick={() => { setResult(null); setAsking(answers.length ? [] : suggestedIds); }}>
      <MailQuestion className="w-4 h-4" /> {label}
    </Button>
  );

  return (
    <section aria-label="Prices from suppliers" className="rise rounded-[26px] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-bold">{answers.length ? 'Prices you asked for' : 'Get a better price first'}</h2>
          <p className="text-sm text-ink-500">
            {!answers.length ? 'Email 2 or more suppliers, compare their answers, then choose.'
              : waiting ? `${offers.length} of ${answers.length} answered. New answers show up here by themselves.`
                : 'Everyone has answered. Add the best ones to your top 3.'}
          </p>
        </div>
        {answers.length ? askButton('secondary', 'Ask more') : askButton('primary', 'Ask for prices')}
      </div>

      {prices.error && <div className="mt-3"><ErrorNote>{prices.error}</ErrorNote></div>}
      {result && (
        <div className="mt-3 space-y-2" role="status">
          <Notice tone="green">Emailed {result.sent.join(', ')}.</Notice>
          {result.failed.map(f => <ErrorNote key={f.supplier}>{f.supplier} was not asked. {f.message}</ErrorNote>)}
        </div>
      )}

      {sorted.length > 0 && (
        <ul className="mt-4 space-y-2">
          {sorted.map(a => {
            const at = picks.findIndex(p => p.supplier_id === a.supplier_id);
            const samePrice = at >= 0 && Number(picks[at].unit_price) === a.net_price;
            const out = excludedIds.includes(a.supplier_id);
            const late = a.delivery_date && needed && a.delivery_date > needed;
            return (
              <li key={a.supplier_id} className="flex flex-wrap md:flex-nowrap items-center gap-x-5 gap-y-3 rounded-[20px] bg-ink-50 p-4">
                <div className="flex items-center gap-3 min-w-0 flex-1 basis-full md:basis-0">
                  <Avatar name={a.supplier} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
                      {a.supplier}
                      {isCheapest(a) && <StatusBadge tone="green" label="cheapest" />}
                      {isFastest(a) && <StatusBadge tone="violet" label="fastest" />}
                    </p>
                    <p className="text-sm text-ink-500">
                      {a.status === 'waiting' ? (daysUntil(a.reply_by) < 0 ? `No answer. They had until ${shortDate(a.reply_by)}.` : `Waiting. Answer by ${shortDate(a.reply_by)}.`)
                        : a.status === 'declined' ? "Can't supply this." : `Answered ${shortDate(a.replied_at)}`}
                    </p>
                    {a.note && <p className="mt-0.5 text-sm text-ink-700 break-words">“{a.note}”</p>}
                  </div>
                </div>
                {a.status === 'answered' ? (
                  <>
                    <Figure label={a.discount_pct > 0 ? `${inr(a.unit_price)} less ${num(a.discount_pct)}%` : `for 1 ${unit || 'piece'}`}>{inr(a.net_price)}</Figure>
                    <Figure label={`for all ${num(request.quantity)}`}>{inr(a.net_price * Number(request.quantity || 0))}</Figure>
                    <Figure label={late ? 'later than needed' : 'first delivery'} warn={late}>{shortDate(a.delivery_date)}</Figure>
                    <Button
                      variant={at >= 0 ? 'secondary' : 'primary'}
                      className="ml-auto md:w-36"
                      disabled={out || samePrice || (at < 0 && picks.length >= 3)}
                      onClick={() => onPick({ supplier_id: a.supplier_id, name: a.supplier }, a.net_price)}
                      aria-label={at >= 0 ? undefined : `Add ${a.supplier} to your top 3`}
                    >
                      {out ? 'Said no' : samePrice ? `Number ${at + 1}` : at >= 0 ? 'Use this price' : <><Plus className="w-4 h-4" /> Add</>}
                    </Button>
                  </>
                ) : !out && <Button className="ml-auto" onClick={() => { setResult(null); setAsking([a.supplier_id]); }} aria-label={`Ask ${a.supplier} again`}>Ask again</Button>}
              </li>
            );
          })}
        </ul>
      )}

      <AskPricesDrawer
        open={asking !== null}
        request={request}
        productName={productName}
        unit={unit}
        sellers={sellers}
        startWith={asking ?? []}
        excludedIds={excludedIds}
        answeredIds={offers.map(a => a.supplier_id)}
        mail={prices.data?.mail}
        onClose={() => setAsking(null)}
        onAsked={res => { setAsking(null); setResult(res); prices.reload(); }}
      />
    </section>
  );
}

function Figure({ label, warn, children }) {
  return (
    <div className="min-w-[5.5rem] md:w-32 md:flex-shrink-0">
      <div className="text-[17px] font-bold tabular-nums">{children}</div>
      <div className={`text-[13px] ${warn ? 'font-semibold text-amber-800' : 'text-ink-500'}`}>{label}</div>
    </div>
  );
}
