import React from 'react';
import { Button, StatusBadge } from '@/modules/procurement/components/ui';
import { Journey, PanelButton, PanelFoot, PanelHead, Tiles } from '@/modules/procurement/components/board';
import { inr } from '@/modules/procurement/utils/format';
import customerOrdersApi from '../api/customerOrdersApi';
import { useLoad } from '../hooks/useLoad';
import { FULFILMENT, PAYMENT, itemsText, journeyOf, nextText, placedText, statusLabel, statusTone, waitedText } from '../utils/orderText';

/** How much of this product is still free on the shelf once every order's hold is counted. */
export function StockNote({ line, dark }) {
  const n = Number(line.available_now ?? 0);
  if (line.available_now == null) return null;
  if (n <= 0) return <span className={`block text-[13px] font-semibold ${dark ? 'text-amber-200' : 'text-amber-700'}`}>Last ones on the shelf</span>;
  if (n <= 5) return <span className={`block text-[13px] ${dark ? 'text-amber-200' : 'text-amber-700'}`}>Only {n} more on the shelf</span>;
  return <span className={`block text-[13px] ${dark ? 'text-white/75' : 'text-ink-500'}`}>{n} more on the shelf</span>;
}

/**
 * The chosen order in the purple panel. It loads the full order (lines and
 * stock), so the manager can check the shelf before deciding.
 */
export default function OrderPanel({ row, canDecide, onDecide, onOpen }) {
  const one = useLoad((opts) => customerOrdersApi.get(row.order_id, opts), [row.order_id, row.status]);
  const o = one.data ? { ...row, ...one.data } : row;
  const journey = journeyOf(o);
  const waiting = o.status === 'ordered';

  return (
    <>
      <PanelHead
        over={<span className="font-semibold">#{o.order_id} · {placedText(o.created_at)}</span>}
        badges={<StatusBadge dark tone={statusTone(o.status)} label={statusLabel(o)} />}
        title={o.contact_name || 'Customer'}
      />
      {/* Tiles capitalise every word; normal-case keeps "Cash on delivery" as written */}
      <Tiles
        items={[
          ['Total', inr(o.total_amount)],
          ['Items', <span className="normal-case">{itemsText(o.item_count ?? o.items?.length ?? 0)}</span>],
          [FULFILMENT[o.fulfilment_type], <span className="normal-case">{PAYMENT[o.payment_method]}</span>],
          waiting ? ['Waiting', <span className="normal-case">{waitedText(o.waited_minutes)}</span>] : null,
        ]}
      />

      <div className="mt-5 rounded-[20px] bg-white/[0.1] px-4 py-3">
        {one.loading && !one.data && <p className="text-[13px] text-white/80">Loading the items…</p>}
        {one.error && <p className="text-[13px] text-white/90">Couldn't load the items: {one.error}</p>}
        {one.data && (
          <ul className="divide-y divide-white/15">
            {(o.items || []).slice(0, 4).map((l) => (
              <li key={l.product_id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <span className="min-w-0">
                  <span className="block font-semibold truncate">{l.quantity} × {l.product_name}</span>
                  <StockNote line={l} dark />
                </span>
                <span className="text-sm font-bold tabular-nums whitespace-nowrap">{inr(l.line_total)}</span>
              </li>
            ))}
            {(o.items || []).length > 4 && <li className="pt-2 text-[13px] text-white/80">and {o.items.length - 4} more. See details.</li>}
          </ul>
        )}
        {o.fulfilment_type === 'delivery' && o.delivery_address && <p className="mt-3 pt-3 border-t border-white/15 text-[13px] text-white/85">Deliver to: {o.delivery_address}</p>}
        {o.note && <p className="mt-1 text-[13px] text-white/85">Note: {o.note}</p>}
      </div>

      {journey && <Journey steps={journey.steps} at={journey.at} done={journey.done} />}

      <PanelFoot text={nextText(o, canDecide)}>
        {waiting && canDecide ? (
          <>
            <Button variant="glass" onClick={() => onDecide('reject', o)}>Reject</Button>
            <Button variant="white" onClick={() => onDecide('approve', o)}>Approve</Button>
          </>
        ) : (
          <PanelButton ghost onClick={() => onOpen(o)}>See details</PanelButton>
        )}
      </PanelFoot>
    </>
  );
}
