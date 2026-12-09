import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, Copy, Mail } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Drawer, DetailList, Section, StatusBadge, Button, ErrorNote, Notice, Field, inputClass } from './ui';
import Countdown from './Countdown';
import { AiSource } from './AiPanels';
import { date, dateTime, inr, itemsOf, num, offerOf, REPLY_HOURS, PRIORITY_LABELS } from '../utils/format';

const EDITABLE = ['draft', 'pending_approval', 'approved'];

/** One PO: details, editable lines (before sending), and the action for its current status. */
export default function PurchaseOrderDrawer({ poId, onClose, onChanged, onOpenPo }) {
  const open = Boolean(poId);
  const detail = useApi(opts => procurementApi.getPurchaseOrder(poId, opts), [poId], {
    enabled: open,
    live: d => d.purchase_order?.status === 'sent', // waiting for the supplier's click
  });
  const raw = detail.data?.purchase_order;
  // approved_amount: what was approved for all its items together
  const po = useMemo(() => raw && { ...raw, approved_amount: detail.data.approved_amount }, [raw, detail.data]);

  const refresh = () => {
    detail.reload();
    onChanged?.();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title={po ? `${po.po_number} · ${po.supplier?.name || 'No supplier'}` : 'Purchase order'}
      subtitle={po && <span className="inline-flex gap-1.5"><StatusBadge status={po.status} /><StatusBadge status={po.request?.priority} /></span>}
    >
      {detail.error && <ErrorNote>{detail.error}</ErrorNote>}
      {detail.loading && !po && <p className="text-sm text-ink-500">Loading…</p>}
      {po && (
        <>
          <Section title="Order">
            <DetailList
              items={[
                po.lines.length > 1
                  ? ['Items', `${po.lines.length} items: ${po.lines.map(l => l.item_description).join(', ')}`]
                  : ['Request', po.request ? `${po.request.request_number} · ${po.request.product_name || ''}` : '—'],
                ['Supplier', po.supplier ? `${po.supplier.name}${po.supplier.city ? `, ${po.supplier.city}` : ''}` : '—'],
                ['Total', <b key="t">{inr(po.total_amount)}</b>],
                ['Approved amount', inr(po.approved_amount ?? po.request?.total_estimate)],
                ['Ordered', date(po.order_date)],
                ['Expected delivery', date(po.expected_delivery)],
                ['Approved by', po.approved_by ? `${detail.data.approved_by_name || 'Manager'} · ${dateTime(po.approved_at)}` : 'Not approved yet'],
                ['Created via', po.created_via],
                po.cancellation_reason && ['Reason', po.cancellation_reason],
              ]}
            />
          </Section>

          {EDITABLE.includes(po.status) ? <LinesEditor po={po} onSaved={refresh} /> : <LinesView po={po} />}

          <PoActions key={po.id + po.status} po={po} mail={detail.data.mail} emailDraft={detail.data.ai_email_draft} onDone={refresh} onOpenPo={onOpenPo} />
        </>
      )}
    </Drawer>
  );
}

function LinesView({ po }) {
  return (
    <Section title="Lines">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-ink-500"><th className="py-1">Item</th><th className="py-1 text-right">Qty</th><th className="py-1 text-right">Unit price</th><th className="py-1 text-right">Total</th><th className="py-1 text-right">Received</th></tr></thead>
        <tbody>
          {po.lines.map(l => (
            <tr key={l.id} className="border-t border-ink-100">
              <td className="py-1.5">{l.item_description}</td>
              <td className="py-1.5 text-right tabular-nums">{num(l.quantity)}</td>
              <td className="py-1.5 text-right tabular-nums">{inr(l.unit_price)}</td>
              <td className="py-1.5 text-right tabular-nums">{inr(l.line_total)}</td>
              <td className="py-1.5 text-right tabular-nums">{num(l.received_quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** Draft PO editing (before sending). Raising the total above the approval sends it back for approval. */
function LinesEditor({ po, onSaved }) {
  const [lines, setLines] = useState([]);
  const [expected, setExpected] = useState('');
  useEffect(() => {
    setLines(po.lines.map(l => ({ id: l.id, item: l.item_description, quantity: String(l.quantity), unit_price: String(l.unit_price) })));
    setExpected(po.expected_delivery || '');
  }, [po]);
  const save = useMutation(body => procurementApi.updatePurchaseOrder(po.id, body));
  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);
  const changed = expected !== (po.expected_delivery || '') ||
    lines.some(l => { const o = po.lines.find(x => x.id === l.id); return Number(o.quantity) !== Number(l.quantity) || Number(o.unit_price) !== Number(l.unit_price); });

  const onSave = async () => {
    const res = await save.run({
      expected_delivery: expected || null,
      lines: lines.map(l => ({ id: l.id, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
    });
    if (res) onSaved();
  };

  return (
    <Section title="Lines (editable until sent)">
      <p className="mb-3 text-sm text-ink-500">
        Other items approved for {po.supplier?.name || 'this supplier'} are added to this order until you send it, so the supplier gets one order.
      </p>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={l.id} className="grid grid-cols-6 gap-2 items-end">
            <div className="col-span-2 text-sm text-ink-900 pb-2">{l.item}</div>
            <Field label="Qty" error={save.fieldErrors[`lines.${i}.quantity`]}>
              <input type="number" min="0" step="any" value={l.quantity} onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} className={inputClass} />
            </Field>
            <Field label="Unit price ₹" error={save.fieldErrors[`lines.${i}.unit_price`]}>
              <input type="number" min="0" step="0.01" value={l.unit_price} onChange={e => setLines(ls => ls.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)))} className={inputClass} />
            </Field>
            <div className="col-span-2 text-right text-sm tabular-nums pb-2">{inr(Number(l.quantity || 0) * Number(l.unit_price || 0))}</div>
          </div>
        ))}
        <div className="grid grid-cols-6 gap-2 items-end">
          <div className="col-span-3">
            <Field label="Expected delivery" error={save.fieldErrors.expected_delivery}>
              <input type="date" value={expected} onChange={e => setExpected(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div className="col-span-3 text-right text-sm pb-2">New total <b>{inr(total)}</b></div>
        </div>
        {save.error && !Object.keys(save.fieldErrors).length && <ErrorNote>{save.error}</ErrorNote>}
        {changed && (
          <div className="flex justify-end">
            <Button variant="primary" busy={save.busy} onClick={onSave}>Save changes</Button>
          </div>
        )}
      </div>
    </Section>
  );
}

/** The one action that fits the PO's current status. */
function PoActions({ po, mail, emailDraft, onDone, onOpenPo }) {
  const [comment, setComment] = useState('');
  const approve = useMutation(() => procurementApi.approvePurchaseOrder(po.id, { comment: comment || null }));
  const reject = useMutation(() => procurementApi.rejectPurchaseOrder(po.id, { comment }));
  const openAttempt = (po.dispatch_attempts || []).find(a => a.outcome === 'pending');

  const history = <DispatchHistory po={po} />;

  if (['draft', 'approved'].includes(po.status) && po.approved_by) {
    return (
      <>
        {/* a changed order needs a new email, so the key follows the order's facts */}
        <SendSection key={JSON.stringify([po.expected_delivery, po.lines.map(l => [l.quantity, l.unit_price])])} po={po} mail={mail} saved={emailDraft} onDone={onDone} />
        {history}
      </>
    );
  }

  if (po.status === 'draft' && !po.approved_by) {
    return <Section title="Send to supplier"><Notice>This draft has no approval yet, so it can't be sent.</Notice></Section>;
  }

  if (po.status === 'sent') {
    return (
      <>
        <Section title="Waiting for the supplier's reply">
          {openAttempt ? <Countdown deadline={openAttempt.deadline_at} /> : <p className="text-sm text-ink-500">No open dispatch attempt.</p>}
          <p className="text-xs text-ink-500 mt-1">
            {mail?.automation && mail.emailed_attempt_ids.includes(openAttempt?.id)
              ? `${openAttempt.reminder_sent_at ? `Reminder sent ${dateTime(openAttempt.reminder_sent_at)}.` : 'The supplier gets a reminder halfway.'} With no reply by the deadline, the next supplier is tried automatically.`
              : 'Nothing happens automatically at the deadline. If they don\'t answer, mark it as timed out.'}
          </p>
          <ReplyActions po={po} mail={mail} deadline={openAttempt?.deadline_at} onDone={onDone} onOpenPo={onOpenPo} />
        </Section>
        {history}
      </>
    );
  }

  if (po.status === 'confirmed') {
    return <><ConfirmedSection po={po} onDone={onDone} />{history}</>;
  }

  if (po.status === 'pending_approval') {
    return (
      <Section title="Manager approval">
        <Notice>This PO needs a manager's approval before it can be sent{Number(po.total_amount) > Number(po.approved_amount ?? po.request?.total_estimate ?? 0) ? ' (its total is above the approved amount)' : po.lines.length > 1 ? ' (an item was added to it)' : ''}.</Notice>
        <div className="mt-3 space-y-2">
          <Field label="Comment" hint="Required to reject. Rejecting moves on to the next supplier in the top 3.">
            <input value={comment} onChange={e => setComment(e.target.value)} className={inputClass} />
          </Field>
          {(approve.error || reject.error) && <ErrorNote>{approve.error || reject.error}</ErrorNote>}
          <div className="flex gap-2">
            <Button variant="success" busy={approve.busy} onClick={async () => (await approve.run()) && onDone()}>Approve PO</Button>
            <Button variant="danger" busy={reject.busy} disabled={comment.trim().length < 3} onClick={async () => (await reject.run()) && onDone()}>Reject</Button>
          </div>
        </div>
      </Section>
    );
  }
  return history;
}

/** Who really gets the email: the supplier, a test inbox, or nobody. */
const MAIL_MODES = {
  live: mail => ({ tone: 'blue', text: <>This will be emailed to the supplier at <b>{mail.to}</b>.</>, button: 'Send email to supplier' }),
  test: mail => ({ tone: 'amber', text: <>Test mode: the email goes to <b>{mail.to}</b>, not to the supplier. The order is still marked as sent.</>, button: 'Send test email' }),
  log: () => ({ tone: 'amber', text: <>Test mode: the email is written to the backend log and nobody receives it. The order is still marked as sent.</>, button: 'Send to log (test)' }),
};

/** Email the order (AI draft, standard text or by hand, always editable), or mark it as sent outside the system. */
function SendSection({ po, mail, saved, onDone }) {
  const [email, setEmail] = useState(saved ? { subject: saved.subject, body: saved.body } : null);
  const [source, setSource] = useState(saved);
  const [copied, setCopied] = useState(false);
  const draft = useMutation(() => procurementApi.draftEmail(po.id));
  const send = useMutation(() => procurementApi.markSent(po.id, { email: email?.subject.trim() && email.body.trim() ? email : null }));
  const emailIt = useMutation(() => procurementApi.emailPurchaseOrder(po.id, email));
  const mode = mail?.ready ? MAIL_MODES[mail.mode]?.(mail) : null;
  const written = Boolean(email?.subject.trim() && email.body.trim());
  const set = k => e => { setCopied(false); setEmail(x => ({ ...x, [k]: e.target.value })); };

  const onDraft = async () => {
    const res = await draft.run();
    if (res) {
      setEmail({ subject: res.subject, body: res.body });
      setSource(res);
    } else {
      setEmail(x => x || { subject: `Purchase Order ${po.po_number}`, body: '' }); // AI down: write it by hand
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${email.subject}\n\n${email.body}`);
      setCopied(true);
    } catch { /* clipboard blocked: the text can still be selected */ }
  };

  return (
    <Section title="Send to supplier">
      <p className="text-sm text-ink-600 mb-3">
        Email the PO to {po.supplier?.name || 'the supplier'} from here, or send it yourself (phone, WhatsApp) and mark it as sent.
        The reply clock starts then: <b>{REPLY_HOURS[po.request?.priority] ?? REPLY_HOURS.medium} business hours</b> (9 AM–8 PM) for a {(PRIORITY_LABELS[po.request?.priority] || 'Normal').toLowerCase()}-priority request.
      </p>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button busy={draft.busy} onClick={onDraft}>{!draft.busy && <Sparkles className="w-4 h-4" />} {source ? 'Draft again with AI' : 'Draft email with AI'}</Button>
          {mail?.standard && <Button onClick={() => { setEmail({ subject: mail.standard.subject, body: mail.standard.body }); setSource(null); setCopied(false); }}><Mail className="w-4 h-4" /> Use standard email</Button>}
          {source && <AiSource model={source.model} fake={source.fake} at={source.generated_at} />}
        </div>
        {draft.error && <Notice>{draft.error} {email?.body ? 'The text below was kept.' : 'You can write the email yourself below.'}</Notice>}
        {email && (
          <>
            <Field label="Subject"><input value={email.subject} onChange={set('subject')} maxLength={200} className={inputClass} /></Field>
            <Field label="Message" hint="Check and edit before sending. The line in [brackets] becomes the Confirm / Decline buttons. If you send it yourself, remove that line.">
              <textarea rows={14} value={email.body} onChange={set('body')} maxLength={10000} className={inputClass} />
            </Field>
            <Button onClick={copy} disabled={!email.body.trim()}><Copy className="w-4 h-4" /> {copied ? 'Copied' : 'Copy email'}</Button>
          </>
        )}
        {email && (mode ? <Notice tone={mode.tone}>{mode.text}</Notice> : <Notice>{mail?.problem || 'Emailing from here is not set up.'}</Notice>)}
        {(emailIt.error || send.error) && <ErrorNote>{emailIt.error || send.error}</ErrorNote>}
        <div className="flex flex-wrap gap-2">
          {email && mode && (
            <Button variant="primary" busy={emailIt.busy} disabled={!written || !po.supplier_id || send.busy} onClick={async () => (await emailIt.run()) && onDone()}>
              {!emailIt.busy && <Mail className="w-4 h-4" />} {mode.button}
            </Button>
          )}
          <Button variant={email && mode ? undefined : 'primary'} busy={send.busy} disabled={!po.supplier_id || emailIt.busy} onClick={async () => (await send.run()) && onDone()}>
            Mark as sent (sent outside the system)
          </Button>
        </div>
      </div>
    </Section>
  );
}

/** Was the yes or no that staff typed in true? */
const CHECKS = {
  waiting: ['amber', 'not checked yet'],
  supplier: ['green', 'the supplier pressed the same button'],
  mismatch: ['red', 'the supplier pressed the other button'],
  manager: ['green', 'checked by a manager'],
  wrong: ['red', 'not true'],
  none: ['amber', 'typed in by hand, never checked'],
};

/** Who confirmed it? A yes that was only typed in can be taken back. */
function ConfirmedSection({ po, onDone }) {
  const [comment, setComment] = useState('');
  const [asking, setAsking] = useState(false);
  const reopen = useMutation(() => procurementApi.reopen(po.id, { comment }));
  const yes = (po.vendor_responses || []).filter(r => r.intent === 'confirm');
  const own = yes.some(r => r.channel === 'button');
  const last = yes[yes.length - 1];
  return (
    <Section title="Next">
      {own || !last
        ? <Notice tone="green">{own ? 'The supplier confirmed this themselves, through the email link.' : 'Confirmed.'} Track delivery in <b>Deliveries &amp; Receipts</b>.</Notice>
        : (
          <div className="space-y-3">
            <Notice tone={last.check === 'manager' ? 'green' : 'amber'}>
              {last.check === 'manager' ? 'Confirmed: a manager checked it.' : 'Confirmed only because someone typed it in. The supplier never pressed Confirm.'} Track delivery in <b>Deliveries &amp; Receipts</b>.
            </Notice>
            {!asking ? <Button onClick={() => setAsking(true)}>This isn't true</Button> : (
              <>
                <Field label="What is wrong?" required hint="The order goes back to waiting for the supplier's answer.">
                  <input autoFocus value={comment} onChange={e => setComment(e.target.value)} maxLength={1000} className={inputClass} />
                </Field>
                {reopen.error && <ErrorNote>{reopen.error}</ErrorNote>}
                <div className="flex gap-2">
                  <Button variant="danger" busy={reopen.busy} disabled={comment.trim().length < 3} onClick={async () => (await reopen.run()) && onDone()}>Set back to waiting</Button>
                  <Button onClick={() => setAsking(false)}>Cancel</Button>
                </div>
              </>
            )}
          </div>
        )}
    </Section>
  );
}

/** Every time this PO was sent, with deadline and outcome. */
function DispatchHistory({ po }) {
  const attempts = po.dispatch_attempts || [];
  const responses = po.vendor_responses || [];
  if (!attempts.length && !responses.length) return null;
  return (
    <Section title="Dispatch & replies">
      <ul className="space-y-1.5 text-sm">
        {attempts.map(a => (
          <li key={a.id} className="flex justify-between gap-3">
            <span>Sent {dateTime(a.sent_at)} · reply by {dateTime(a.deadline_at)}{a.reminder_sent_at && ` · reminded ${dateTime(a.reminder_sent_at)}`}</span>
            <StatusBadge status={a.outcome} />
          </li>
        ))}
        {responses.map(r => (
          <li key={r.id} className="flex justify-between gap-3">
            <span>
              Reply ({r.channel === 'button' ? 'email link' : r.channel}): <b>{r.intent}</b>
              {r.counter_price != null && ` · counter ${inr(r.counter_price)}/unit`}
              {r.counter_qty != null && ` · can supply ${num(r.counter_qty)}`}
              {r.new_delivery_date && ` · delivery on ${date(r.new_delivery_date)}`}
              {r.raw_text && <span className="text-ink-500"> · “{r.raw_text}”</span>}
              {CHECKS[r.check] && <span className="block mt-0.5"><StatusBadge tone={CHECKS[r.check][0]} label={CHECKS[r.check][1]} />{r.check_comment && <span className="text-ink-500"> {r.check_comment}</span>}</span>}
            </span>
            <span className="text-ink-500 whitespace-nowrap">{dateTime(r.received_at)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const INTENTS = [
  { value: 'confirm', label: 'Confirmed: will supply as ordered' },
  { value: 'decline', label: 'Declined: cannot supply' },
  { value: 'counter', label: 'Counter-offer: different price or delivery date' },
  { value: 'partial', label: 'Partial: can supply less' },
  { value: 'question', label: 'Question / other' },
];

/** A typed-in yes or no waits here until the supplier presses the button or a manager checks it. */
function ReplyCheck({ response, po, mail, onDone }) {
  const [comment, setComment] = useState('');
  const decide = useMutation(decision => procurementApi.decideResponse(response.id, { decision, comment }));
  const ask = useMutation(() => procurementApi.askSupplier(po.id));
  const said = response.intent === 'confirm' ? 'yes' : 'no';
  return (
    <div className="mt-4 space-y-4 border-t border-ink-100 pt-4">
      <Notice>
        Someone typed in that the supplier said <b>{said}</b>{response.raw_text && <>: “{response.raw_text}”</>}. The order stays <b>sent</b> until this is checked.
        {response.ai_intent && response.ai_intent !== response.intent && <p className="mt-1 font-semibold">The AI read that message differently: {response.ai_intent}.</p>}
      </Notice>
      <div>
        <h4 className="text-sm font-bold">1. Let the supplier answer (best)</h4>
        <p className="text-sm text-ink-600 mt-0.5 mb-2">They press Confirm or Decline in the email, and this page updates by itself.</p>
        {mail?.ready
          ? <Button busy={ask.busy} onClick={async () => onDone(await ask.run())}><Mail className="w-4 h-4" /> {mail.asked_at ? 'Email them again' : 'Email them to press the button'}</Button>
          : <p className="text-sm text-ink-600">{mail?.problem || 'Emailing from here is not set up.'}</p>}
        {mail?.asked_at && <p className="text-xs text-ink-500 mt-1.5">Asked {dateTime(mail.asked_at)}{mail.mode === 'test' && ` (test inbox ${mail.to})`}.</p>}
        {ask.error && <ErrorNote>{ask.error}</ErrorNote>}
      </div>
      <div>
        <h4 className="text-sm font-bold">2. Or a manager checks it</h4>
        <div className="mt-2 space-y-2">
          <Field label="How did you check it?" required>
            <input value={comment} onChange={e => setComment(e.target.value)} maxLength={1000} placeholder="e.g. called them, or saw their email" className={inputClass} />
          </Field>
          {decide.error && <ErrorNote>{decide.error}</ErrorNote>}
          <div className="flex flex-wrap gap-2">
            <Button variant="success" busy={decide.busy} disabled={comment.trim().length < 3} onClick={async () => onDone(await decide.run('accept'))}>It's true, they said {said}</Button>
            <Button variant="danger" busy={decide.busy} disabled={comment.trim().length < 3} onClick={async () => onDone(await decide.run('reject'))}>Not true, keep waiting</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

const EMPTY_REPLY = { intent: '', counter_price: '', counter_qty: '', new_delivery_date: '', notes: '' };

/** Record the supplier's reply (by hand, or pre-filled by the AI from the pasted message), mark a timeout, or decide on a counter-offer. */
function ReplyActions({ po, mail, deadline, onDone, onOpenPo }) {
  const [form, setForm] = useState(EMPTY_REPLY);
  const [differs, setDiffers] = useState(false); // the AI read something else than what was chosen
  const [reading, setReading] = useState(null); // what the AI made of form.notes
  const [result, setResult] = useState(null);
  const record = useMutation(body => procurementApi.recordResponse(po.id, body));
  const timeout = useMutation(() => procurementApi.markTimedOut(po.id));
  const pendingDecision = (po.vendor_responses || []).find(r => ['counter', 'partial'].includes(r.intent) && !r.handled_at);
  const pendingCheck = (po.vendor_responses || []).find(r => r.check === 'waiting');
  const set = k => e => {
    setForm(f => ({ ...f, [k]: e.target.value }));
    setDiffers(false);
    record.clearField(k);
  };
  const classify = useMutation(text => procurementApi.classifyReply(po.id, { text }));
  const onClassify = async () => {
    setReading(null);
    const res = await classify.run(form.notes);
    if (!res) return;
    setReading(res);
    setForm(f => ({
      ...f,
      intent: res.intent === 'unclear' ? '' : res.intent,
      counter_price: res.counter_price ?? '',
      counter_qty: res.counter_qty ?? '',
      new_delivery_date: res.new_delivery_date ?? '',
    }));
  };

  const finish = res => {
    if (!res) return;
    if (res.purchase_order?.status === 'sent') { // still open: back to the form, or to the check
      setForm(EMPTY_REPLY);
      setReading(null);
    } else {
      setResult(res);
    }
    onDone();
  };
  const submit = async () => {
    // A yes or no: first see if the AI reads the same in the message. AI down = carry on, it gets checked anyway.
    let read = reading;
    if (['confirm', 'decline'].includes(form.intent) && form.notes.trim().length >= 3 && !differs) {
      read = read || (await classify.run(form.notes)) || null;
      setReading(read);
      if (read && read.intent !== form.intent) {
        setDiffers(true);
        return;
      }
    }
    finish(await record.run({
      intent: form.intent,
      channel: 'manual',
      notes: form.notes || null,
      counter_price: form.intent === 'counter' && form.counter_price !== '' ? Number(form.counter_price) : null,
      counter_qty: form.intent === 'partial' ? Number(form.counter_qty) : null,
      new_delivery_date: (['counter', 'partial'].includes(form.intent) && form.new_delivery_date) || null,
      ai_classification_id: read?.classification_id ?? null,
    }));
  };

  if (result) return <FallbackResult result={result} onOpenPo={onOpenPo} />;
  if (pendingCheck) return <ReplyCheck response={pendingCheck} po={po} mail={mail} onDone={finish} />;
  if (pendingDecision) return <CounterDecision response={pendingDecision} po={po} onDone={finish} />;

  const orderedQty = po.lines.reduce((s, l) => s + Number(l.quantity), 0);
  const many = po.lines.length > 1;
  return (
    <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
      <Field label="Their message or your notes" error={record.fieldErrors.notes}>
        {/* a reading belongs to the exact text it was made from */}
        <textarea rows={4} maxLength={4000} value={form.notes} onChange={e => { set('notes')(e); setReading(null); }} placeholder="Paste the supplier's message, or note what they said" className={inputClass} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button busy={classify.busy} disabled={!form.notes.trim()} onClick={onClassify}>{!classify.busy && <Sparkles className="w-4 h-4" />} Classify with AI</Button>
        {reading && <AiSource model={reading.model} fake={reading.fake} />}
      </div>
      {classify.error && <Notice>{classify.error} Fill in the reply yourself below.</Notice>}
      {reading && (
        <Notice tone={reading.needs_review ? 'amber' : 'blue'}>
          <p>{reading.summary} <span className="opacity-75">({Math.round(reading.confidence * 100)}% sure)</span></p>
          {reading.new_delivery_date && <p className="mt-1">They propose delivery on <b>{date(reading.new_delivery_date)}</b> instead of {date(po.expected_delivery)}.</p>}
          {reading.needs_review && (
            <>
              <p className="mt-1 font-semibold">Manager review: a manager has to check and record this reply.</p>
              <ul className="list-disc pl-4">{reading.review_reasons.map(r => <li key={r}>{r}</li>)}</ul>
            </>
          )}
          {!reading.needs_review && !differs && <p className="mt-1">The form below was filled in. Check it before recording.</p>}
        </Notice>
      )}
      <Field label="Supplier's reply" required error={record.fieldErrors.intent}>
        <select value={form.intent} onChange={set('intent')} className={inputClass}>
          <option value="">Choose what they answered</option>
          {INTENTS.filter(i => !(many && i.value === 'partial')).map(i => <option key={i.value} value={i.value}>{many && i.value === 'counter' ? 'Counter-offer: different delivery date' : i.label}</option>)}
        </select>
      </Field>
      {many && ['counter', 'question'].includes(form.intent) && <Notice>This order has {po.lines.length} items. A new price or a smaller quantity for one item can't be recorded here yet: agree it with the supplier, then record Confirmed or Declined.</Notice>}
      {form.intent === 'counter' && !many && (
        <Field label="Their price per unit ₹" error={record.fieldErrors.counter_price} hint={`Ordered at ${inr(po.lines[0]?.unit_price)} per unit. Leave empty if only the date changes. A manager decides.`}>
          <input type="number" min="0" step="0.01" value={form.counter_price} onChange={set('counter_price')} className={inputClass} />
        </Field>
      )}
      {form.intent === 'partial' && (
        <Field label="Quantity they can supply" required error={record.fieldErrors.counter_qty} hint={`Ordered ${num(orderedQty)}. A manager decides.`}>
          <input type="number" min="0" step="any" value={form.counter_qty} onChange={set('counter_qty')} className={inputClass} />
        </Field>
      )}
      {['counter', 'partial'].includes(form.intent) && (
        <Field label="Their delivery date" error={record.fieldErrors.new_delivery_date} hint={`Expected ${date(po.expected_delivery)}. Leave empty if it stays the same.`}>
          <input type="date" value={form.new_delivery_date} onChange={set('new_delivery_date')} className={inputClass} />
        </Field>
      )}
      {(record.error || timeout.error) && !Object.keys(record.fieldErrors).length && <ErrorNote>{record.error || timeout.error}</ErrorNote>}
      {differs && <Notice>You chose <b>{INTENTS.find(i => i.value === form.intent)?.label.split(':')[0].toLowerCase()}</b>, but the AI doesn't read that in the message. Change it, or record it anyway.</Notice>}
      {['confirm', 'decline'].includes(form.intent) && <p className="text-sm text-ink-600">This doesn't change the order yet. The supplier or a manager has to check it first.</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" busy={record.busy || classify.busy} disabled={!form.intent} onClick={submit}>{differs ? 'Record it anyway' : 'Record reply'}</Button>
        <Button variant="danger" busy={timeout.busy} disabled={Boolean(deadline) && new Date(deadline) > new Date()} title="Only after the deadline" onClick={async () => finish(await timeout.run())}>Mark as timed out</Button>
      </div>
      <p className="text-xs text-ink-500">You can mark it as timed out after the deadline. Declined or timed out → the next supplier in the approved top 3 gets a new PO.</p>
    </div>
  );
}

function CounterDecision({ response, po, onDone }) {
  const [comment, setComment] = useState('');
  const decide = useMutation(decision => procurementApi.decideResponse(response.id, { decision, comment: comment || null }));
  const { newTotal } = offerOf(response, po.lines[0]);

  return (
    <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
      <Notice>
        {response.counter_price != null && <>The supplier offered <b>{inr(response.counter_price)}</b> per unit instead of {inr(po.lines[0]?.unit_price)}. </>}
        {response.counter_qty != null && <>The supplier can supply only <b>{num(response.counter_qty)}</b> of {num(po.lines[0]?.quantity)}. </>}
        {response.new_delivery_date && <>They can deliver on <b>{date(response.new_delivery_date)}</b> instead of {date(po.expected_delivery)}; accepting changes the expected delivery date.</>}
        {' '}New total if accepted: <b>{inr(newTotal)}</b> (approved amount {inr(po.request?.total_estimate)}).
      </Notice>
      <Field label="Comment" hint="Required to reject. Rejecting moves on to the next supplier.">
        <input value={comment} onChange={e => setComment(e.target.value)} className={inputClass} />
      </Field>
      {decide.error && <ErrorNote>{decide.error}</ErrorNote>}
      <div className="flex gap-2">
        <Button variant="success" busy={decide.busy} onClick={async () => onDone(await decide.run('accept'))}>Accept</Button>
        <Button variant="danger" busy={decide.busy} disabled={comment.trim().length < 3} onClick={async () => onDone(await decide.run('reject'))}>Reject</Button>
      </div>
    </div>
  );
}

/** What happened after a reply: confirmed, or which fallback PO was created. */
function FallbackResult({ result, onOpenPo }) {
  const status = result.purchase_order?.status;
  const next = result.fallback_po;
  if (status === 'confirmed') return <div className="mt-4"><Notice tone="green">Confirmed. Track delivery in <b>Deliveries &amp; Receipts</b>.</Notice></div>;
  if (status === 'sent') return <div className="mt-4"><Notice tone="blue">Reply recorded.</Notice></div>;
  if (next) {
    return (
      <div className="mt-4 space-y-2">
        <Notice tone={next.status === 'draft' ? 'green' : 'amber'}>
          Moved on to the next supplier: <b>{next.po_number}</b>{' '}
          {next.status === 'draft'
            ? 'was auto-approved (within the approval limit and ≤10% above the approved amount). Send it next.'
            : 'needs a manager to approve it (over the limit or more than 10% above the approved amount).'}
        </Notice>
        <Button onClick={() => onOpenPo?.(next.id)}>Open {next.po_number}</Button>
      </div>
    );
  }
  return (
    <div className="mt-4">
      <Notice>All suppliers in the approved top 3 declined or timed out. The request is back in <b>Vendor Ranking</b> for a new top 3; these suppliers are excluded.</Notice>
    </div>
  );
}
