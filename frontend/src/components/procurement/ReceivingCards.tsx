import { useState } from 'react';
import { Package, ArrowRight, AlertTriangle, Check } from 'lucide-react';
import type { GoodsReceipt, InventoryItem } from '@/lib/procurement/types';
import { formatDate } from '@/lib/procurement/format';
import { CC, glass } from './ccTheme';

interface Props {
  receipts: GoodsReceipt[];
  inventory: InventoryItem[];
}

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'cyan'; children: string }) {
  const t = {
    ok: { bg: 'rgba(34,197,94,0.14)', fg: '#8CF0AE', bd: 'rgba(34,197,94,0.32)' },
    warn: { bg: 'rgba(251,146,60,0.14)', fg: '#FFC896', bd: 'rgba(251,146,60,0.32)' },
    cyan: { bg: 'rgba(34,211,238,0.12)', fg: '#9FEFFF', bd: 'rgba(34,211,238,0.30)' },
  }[tone];
  return (
    <span
      style={{
        fontSize: 10.5,
        fontWeight: 600,
        padding: '3px 8px',
        borderRadius: 7,
        background: t.bg,
        color: t.fg,
        border: `1px solid ${t.bd}`,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

function Stat({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div style={{ flex: 1, textAlign: 'center' }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: color ?? CC.textHi }}>{value}</div>
      <div style={{ fontSize: 10.5, color: CC.textLo, marginTop: 3 }}>{label}</div>
    </div>
  );
}

const Bar = ({ pct, color }: { pct: number; color: string }) => (
  <div style={{ height: 8, borderRadius: 5, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
    <div
      style={{
        height: '100%',
        width: `${Math.max(0, Math.min(100, pct))}%`,
        background: color,
        transition: 'width 0.8s ease',
      }}
    />
  </div>
);

export default function ReceivingCards({ receipts, inventory }: Props) {
  const [pickedId, setPickedId] = useState('');
  const recent = receipts.slice(0, 8);
  const r = recent.find(x => x.id === pickedId) ?? recent[0];

  const title = (icon: boolean, text: string) => (
    <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
      {icon && <Package size={15} color={CC.cyan} />}
      {text}
    </div>
  );

  if (!r) {
    return (
      <section style={glass({ padding: 20 })}>
        {title(true, 'Goods receipt')}
        <p style={{ fontSize: 12.5, color: CC.textMid, marginTop: 12 }}>
          No goods receipts yet. Record one in the Goods Receipts section and it appears here, with its inventory effect.
        </p>
      </section>
    );
  }

  const ordered = Number(r.po_line?.quantity ?? 0);
  const received = Number(r.quantity_received);
  const accepted = Number(r.quantity_accepted);
  const lineReceived = Number(r.po_line?.received_quantity ?? 0);
  const complete = ordered > 0 && lineReceived >= ordered;
  const lineLabel = r.po_line?.item_description ?? 'Item';

  // The inventory row only shows a clean before/after if this receipt was the last one to touch it.
  const inv = inventory.find(i => i.last_receipt_id === r.id);
  const after = inv ? Number(inv.quantity_on_hand) : null;
  const before = after !== null ? after - accepted : null;
  const target = inv && Number(inv.reorder_point) > 0 ? Number(inv.reorder_point) * 2 : 0;

  return (
    <>
      <section style={glass({ padding: 20 })}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
          {title(true, 'Goods receipt')}
          {r.is_over_receipt ? (
            <Badge tone="warn">Over-receipt</Badge>
          ) : complete ? (
            <Badge tone="ok">Fully received</Badge>
          ) : (
            <Badge tone="cyan">Partial</Badge>
          )}
        </div>

        {recent.length > 1 && (
          <select
            value={r.id}
            onChange={e => setPickedId(e.target.value)}
            style={{
              width: '100%',
              background: CC.glassStrong,
              color: CC.textHi,
              border: `1px solid ${CC.border}`,
              borderRadius: 9,
              padding: '7px 10px',
              fontSize: 12,
              marginBottom: 12,
            }}
          >
            {recent.map(x => (
              <option key={x.id} value={x.id} style={{ color: '#000' }}>
                {x.po?.po_number ?? 'PO'} · {x.po_line?.item_description ?? 'Item'} · {formatDate(x.received_date)}
              </option>
            ))}
          </select>
        )}

        <div style={{ fontSize: 12, color: CC.textMid, marginBottom: 12 }}>
          {r.po?.po_number ?? 'PO'} · {lineLabel}
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <Stat label="Ordered" value={ordered} />
          <Stat label="Received" value={received} color={CC.cyan} />
          <Stat label="Accepted" value={accepted} color={accepted < received ? CC.orange : CC.textHi} />
        </div>

        <Bar pct={ordered > 0 ? (lineReceived / ordered) * 100 : 0} color={`linear-gradient(90deg, ${CC.blue}, ${CC.cyan})`} />
        <div style={{ fontSize: 11, color: CC.textLo, marginTop: 6 }}>
          {lineReceived} of {ordered} received on this line so far
        </div>

        {r.is_over_receipt && (
          <p style={{ fontSize: 11.5, color: CC.orange, marginTop: 10, display: 'flex', gap: 6 }}>
            <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
            More arrived than was still open on this line. Check the stock count before relying on it.
          </p>
        )}
        {accepted < received && (
          <p style={{ fontSize: 11.5, color: CC.textMid, marginTop: 8 }}>
            {received - accepted} unit{received - accepted === 1 ? '' : 's'} not accepted and not added to stock.
          </p>
        )}
      </section>

      <section style={glass({ padding: 20 })}>
        {title(true, 'Inventory update')}
        {after !== null && before !== null ? (
          <>
            <div style={{ fontSize: 12, color: CC.textMid, margin: '6px 0 14px' }}>{inv?.product_name}</div>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Stat label="Before" value={before} />
              <ArrowRight size={15} color={CC.textLo} />
              <Stat label="Added" value={`+${accepted}`} color={CC.cyan} />
              <ArrowRight size={15} color={CC.textLo} />
              <Stat label="After" value={after} color={CC.green} />
            </div>
            {target > 0 && (
              <div style={{ marginTop: 16 }}>
                <Bar pct={(after / target) * 100} color={`linear-gradient(90deg, ${CC.blue}, ${CC.cyan})`} />
                <div style={{ fontSize: 11, color: CC.textLo, marginTop: 6 }}>
                  Stock against a target of {target} (twice the reorder point)
                </div>
              </div>
            )}
            <p style={{ fontSize: 11.5, color: '#8CF0AE', marginTop: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Check size={13} /> Stock updated from this receipt
            </p>
          </>
        ) : (
          <p style={{ fontSize: 12.5, color: CC.textMid, marginTop: 12 }}>
            {accepted > 0 ? `${accepted} unit${accepted === 1 ? '' : 's'} were added to stock. ` : 'Nothing was added to stock. '}
            The before and after view isn't available, because this item has been updated by a later receipt since.
          </p>
        )}
      </section>
    </>
  );
}
