import { useState } from 'react';
import { ClipboardList, Check, X, Loader2 } from 'lucide-react';
import type { PurchaseOrder, ApprovalThreshold } from '@/lib/procurement/types';
import { approvePO, rejectPO } from '@/lib/procurement/poApproval';
import { formatCurrency, formatDate } from '@/lib/procurement/format';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import { CC, glass } from './ccTheme';

interface Props {
  orders: PurchaseOrder[];
  thresholds: ApprovalThreshold[];
  onChanged: () => void;
}

const errMsg = (err: unknown, fallback: string) =>
  (err as { message?: string } | null)?.message || fallback;

export default function DraftPOCard({ orders, thresholds, onChanged }: Props) {
  const { session, profile } = useCurrentUser();
  const [pickedId, setPickedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const drafts = orders.filter(o => o.status === 'draft');
  const po = drafts.find(o => o.id === pickedId) ?? drafts[0];

  const role = profile?.role ?? null;
  const roleLimit = thresholds
    .filter(t => t.role === role && t.is_active)
    .reduce<number | null>((max, t) => (max === null || t.max_amount > max ? t.max_amount : max), null);

  // These mirror the rules the database enforces. The UI only explains them;
  // approve_po is what actually decides.
  let blocker: string | null = null;
  let vendorOnlyBlock = false;
  if (po && !po.approved_by) {
    if (po.created_by && po.created_by === session?.user?.id) {
      blocker = 'You created this PO, so someone else has to approve it.';
    } else if (po.vendor?.source_type === 'new' && !po.vendor?.is_verified) {
      blocker = 'This vendor is new and unverified. Verify the vendor first.';
      vendorOnlyBlock = true;
    } else if (roleLimit === null) {
      blocker = 'No approval limit is set for your role.';
    } else if (Number(po.total_amount) > roleLimit) {
      blocker = `Above your approval limit of ${formatCurrency(roleLimit)}.`;
    }
  }

  const run = async (fn: () => Promise<{ success: boolean; error?: string }>, okText: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await fn();
      if (!result.success) {
        setMessage({ text: result.error || 'The action was refused.', ok: false });
      } else {
        setMessage({ text: okText, ok: true });
        setRejecting(false);
        setReason('');
        onChanged();
      }
    } catch (err) {
      setMessage({ text: errMsg(err, 'Something went wrong.'), ok: false });
    }
    setBusy(false);
  };

  const btn = (bg: string, bd: string, fg: string, disabled: boolean) => ({
    flex: 1,
    borderRadius: 10,
    fontWeight: 600,
    fontSize: 12.5,
    padding: '9px 14px',
    border: `1px solid ${bd}`,
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    justifyContent: 'center' as const,
    background: bg,
    color: fg,
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.45 : 1,
  });

  const label = { fontSize: 10, color: CC.textLo, textTransform: 'uppercase' as const, letterSpacing: 0.5, marginBottom: 4 };

  return (
    <section style={glass({ padding: 20 })}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 8 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <ClipboardList size={15} color={CC.cyan} />
          Draft purchase order
        </div>
        {po && (
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: 7,
              background: 'rgba(34,211,238,0.12)',
              color: '#9FEFFF',
              border: '1px solid rgba(34,211,238,0.30)',
            }}
          >
            {po.po_number}
          </span>
        )}
      </div>

      {!po ? (
        <p style={{ fontSize: 12.5, color: CC.textMid }}>
          No draft POs right now. Drafts created from the Purchase Orders section appear here for approval.
        </p>
      ) : (
        <>
          {drafts.length > 1 && (
            <select
              value={po.id}
              onChange={e => {
                setPickedId(e.target.value);
                setRejecting(false);
                setMessage(null);
              }}
              style={{
                width: '100%',
                background: CC.glassStrong,
                color: CC.textHi,
                border: `1px solid ${CC.border}`,
                borderRadius: 9,
                padding: '7px 10px',
                fontSize: 12,
                marginBottom: 14,
              }}
            >
              {drafts.map(d => (
                <option key={d.id} value={d.id} style={{ color: '#000' }}>
                  {d.po_number} · {d.vendor?.name ?? 'Unknown vendor'}
                </option>
              ))}
            </select>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px', marginBottom: 14 }}>
            <div>
              <div style={label}>Vendor</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{po.vendor?.name ?? 'Unknown'}</div>
            </div>
            <div>
              <div style={label}>Expected delivery</div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{formatDate(po.expected_delivery)}</div>
            </div>
          </div>

          <div style={{ borderTop: `1px solid ${CC.borderSoft}`, borderBottom: `1px solid ${CC.borderSoft}`, margin: '6px 0 14px' }}>
            {(po.lines ?? []).length === 0 && (
              <div style={{ padding: '8px 0', fontSize: 12, color: CC.textLo }}>No line items yet.</div>
            )}
            {(po.lines ?? []).map(l => (
              <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 12, gap: 8 }}>
                <span>{l.item_description}</span>
                <span style={{ color: CC.textMid, whiteSpace: 'nowrap' }}>{l.quantity} u</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
            <span style={{ color: CC.textMid, fontSize: 12 }}>Total amount</span>
            <span style={{ fontSize: 19, fontWeight: 700, color: CC.cyan }}>{formatCurrency(po.total_amount)}</span>
          </div>

          {po.approved_by ? (
            <p style={{ fontSize: 12.5, color: '#8CF0AE' }}>
              Approved {po.approved_at ? `on ${formatDate(po.approved_at)}` : ''}. Send it to the vendor from the Purchase Orders section.
            </p>
          ) : rejecting ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="Reason for rejecting..."
                style={{
                  background: CC.glassStrong,
                  color: CC.textHi,
                  border: `1px solid ${CC.border}`,
                  borderRadius: 9,
                  padding: '8px 10px',
                  fontSize: 12.5,
                }}
              />
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => run(() => rejectPO(po.id, reason), 'PO rejected and cancelled.')}
                  disabled={busy || !reason.trim()}
                  style={btn('rgba(239,68,68,0.12)', 'rgba(239,68,68,0.38)', '#FFC2C2', busy || !reason.trim())}
                >
                  Confirm reject
                </button>
                <button onClick={() => setRejecting(false)} style={btn('transparent', CC.border, CC.textMid, false)}>
                  Back
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => run(() => approvePO(po.id), 'PO approved.')}
                disabled={busy || !!blocker}
                style={btn('rgba(34,197,94,0.16)', 'rgba(34,197,94,0.4)', '#B7FFCF', busy || !!blocker)}
              >
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                Approve
              </button>
              <button
                onClick={() => setRejecting(true)}
                disabled={busy || (!!blocker && !vendorOnlyBlock)}
                style={btn('rgba(239,68,68,0.12)', 'rgba(239,68,68,0.38)', '#FFC2C2', busy || (!!blocker && !vendorOnlyBlock))}
              >
                <X size={14} />
                Reject
              </button>
            </div>
          )}

          {blocker && <p style={{ fontSize: 11.5, color: CC.orange, marginTop: 10 }}>{blocker}</p>}
          {message && (
            <p style={{ fontSize: 12, marginTop: 10, color: message.ok ? '#8CF0AE' : '#FF9E9E' }}>{message.text}</p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 16 }}>
            {[
              'The approver cannot be the person who created the PO.',
              'Amounts above your role limit need a higher role.',
              'New vendors must be verified before approval.',
            ].map(rule => (
              <div
                key={rule}
                style={{
                  fontSize: 11,
                  color: CC.textMid,
                  padding: '7px 10px',
                  borderRadius: 9,
                  background: 'rgba(255,255,255,0.03)',
                  border: `1px solid ${CC.borderSoft}`,
                }}
              >
                {rule}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
