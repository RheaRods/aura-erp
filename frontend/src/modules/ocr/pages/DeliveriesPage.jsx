import { useState, useEffect } from "react";
import {
    PackageX, Hourglass, Mail, Check, X, Clock, Send, ArrowRight, Loader2, Truck,
    PackageCheck, Pencil, AlertTriangle, Lock, Ban, Inbox, RefreshCw, ArrowLeft, CheckCircle2,
} from "lucide-react";
import { Button, Card, Drawer, Section, DetailList, Field, inputClass, StatusBadge, LoadState } from "@/modules/procurement/components/ui";
import {
    PageHead, StatRow, StatCard, Split, Board, FilterPills,
    PanelHead, Tiles, Journey, PanelFoot, PanelButton, Avatar,
} from "@/modules/procurement/components/board";
import { inr, num, shortDate } from "@/modules/procurement/utils/format";

/**
 * Deliveries: goods that arrived damaged, and goods that did not arrive.
 * Everything a manager needs is here. The supplier is only ever emailed; when they reply in their own inbox,
 * the manager types that reply in. Money decisions go to the owner.
 */
const TONE = {
    open: "amber", awaiting_supplier: "amber", in_progress: "blue", with_owner: "violet", closed: "green",
};
const STATUS = {
    open: "Not sent yet", awaiting_supplier: "Waiting for a reply", in_progress: "In progress",
    with_owner: "Handed to the owner", closed: "Solved",
};
/*
 * A case sent to the owner has left the manager's desk.
 *
 * The money decision belongs to the owner, so the manager has nothing left to do on it and it should stop
 * appearing in their open work. It is not finished either - it is handed off, waiting on somebody else -
 * so it has a place of its own rather than being buried in "Open" or counted as solved.
 */
const FILTERS = [
    { value: "", label: "All", test: () => true },
    { value: "open", label: "Open", test: (c) => c.status !== "closed" && c.status !== "with_owner" },
    { value: "mine", label: "Needs me", test: (c) => c.status === "open" || c.status === "awaiting_supplier" || c.overdue_days > 0 },
    { value: "owner", label: "Handed to the owner", test: (c) => c.status === "with_owner" },
    { value: "closed", label: "Solved", test: (c) => c.status === "closed" },
];
const KINDS = { replacement: "Replacement", collection: "Collection", remaining_delivery: "Rest of the delivery" };
const STEPS = ["Found", "Asked supplier", "They replied", "Sorted out", "Closed"];
const stepAt = (c) => ({ open: 0, awaiting_supplier: 1, in_progress: 2, with_owner: 3, closed: 4 }[c.status] ?? 0);
const RESPONSES = [
    ["replace", "Will send replacement goods", ["replacement"]],
    ["collect", "Will collect the rejected goods", ["collection"]],
    ["both", "Will collect and send replacements", ["collection", "replacement"]],
    ["unable", "Cannot deliver the outstanding quantity", []],
    ["refused", "Refuses to replace, collect or refund", []],
    ["other", "Something else", []],
];
const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);
/**
 * How many units this problem is about. An open case calls it case_type, a problem that has no case yet
 * calls it kind, and both land here - so read whichever is present. Reading only case_type made every
 * damaged candidate show "0", because a fully delivered order has nothing outstanding.
 */
const openQty = (c) => ((c.case_type ?? c.kind) === "damaged" ? c.quantity_damaged : c.quantity_outstanding);

/* ---------------------------------------------------------------- problems with no case yet */
function Candidates({ candidates, busy, onOpen }) {
    const real = candidates.filter((c) => !c.within_tolerance);
    const small = candidates.filter((c) => c.within_tolerance);
    return (<Card title="Needs a case" subtitle="Found in the goods receipts, before any bill arrives.">
      <LoadState empty={real.length === 0} emptyTitle="Nothing is waiting"
        emptyText="Every delivery either arrived in full or already has a case.">
        <ul className="grid gap-3 p-5 pt-2 md:grid-cols-2 xl:grid-cols-3">
          {real.map((c) => (<li key={c.key} className="flex flex-col rounded-3xl bg-ink-50 p-4">
            <div className="flex items-center gap-3">
              <Avatar name={c.item_name}/>
              <div className="min-w-0">
                <p className="truncate font-bold text-ink-900">{num(openQty(c))} {c.item_name}</p>
                <p className="text-sm text-ink-500">{c.po_number} · {c.supplier || "no supplier"}</p>
              </div>
            </div>
            <p className="my-3 text-sm text-ink-600">
              {c.kind === "damaged"
                  ? `${num(c.quantity_damaged)} of ${num(c.quantity_received)} failed inspection and are kept apart.`
                  : `${num(c.quantity_received)} of ${num(c.quantity_ordered)} arrived. ${num(c.quantity_outstanding)} still to come.`}
            </p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
              <StatusBadge tone={c.kind === "damaged" ? "red" : "amber"} label={c.kind === "damaged" ? "damaged" : "not received"}/>
              <Button disabled={busy || !c.supplier_id} onClick={() => onOpen(c)}>Open case</Button>
            </div>
          </li>))}
        </ul>
      </LoadState>
      {small.length > 0 && (<p className="px-5 pb-5 text-sm text-ink-500">
        {small.length} small shortage{small.length > 1 ? "s" : ""} inside the allowed tolerance, so no follow-up is needed:{" "}
        {small.map((c) => `${num(c.quantity_outstanding)} ${c.item_name}`).join(", ")}. The missing units are still not stock.
      </p>)}
    </Card>);
}

/* ---------------------------------------------------------------- the email step */
function EmailStep({ c, busy, onDraft, onSend }) {
    const [open, setOpen] = useState(false);
    const [subject, setSubject] = useState("");
    const [body, setBody] = useState("");
    const [purpose, setPurpose] = useState("enquiry");
    const [drafting, setDrafting] = useState(null);
    const [sending, setSending] = useState(false);
    const [failed, setFailed] = useState(null);
    const [handed, setHanded] = useState(null); // the email just sent: its box stays on screen instead of the form
    const sent = (c.emails || []).filter((e) => e.status === "sent").length;
    // the newest email of this case tells whether the one just handed over went out
    const latest = (c.emails || []).reduce((a, e) => (!a || e.email_id > a.email_id ? e : a), null);

    /**
     * Fetches the wording and opens the editor.
     *
     * Writing a draft reads but changes nothing, so these buttons are never disabled by whatever else the
     * screen is doing - a manager must always be able to start an email. And a failure is shown: this used
     * to swallow the error and simply not open, which looks exactly like a dead button.
     */
    const start = async (p) => {
        setPurpose(p);
        setFailed(null);
        setDrafting(p);
        try {
            const d = await onDraft(c.case_id, p);
            if (d && d.subject !== undefined) {
                setSubject(d.subject);
                setBody(d.body);
                setOpen(true);
            } else {
                setFailed("The draft came back empty. Check the backend is running on port 8010.");
            }
        } catch (err) {
            setFailed(err instanceof Error ? err.message : "Could not write the draft.");
        } finally {
            setDrafting(null);
        }
    };

    if (!open && handed) {
        const status = stuck(latest ?? {}) ? "failed"
            : sending || !latest || latest.status === "draft" ? "sending" : latest.status;
        return (<div>
          {status === "sending" ? (
            <p className="flex items-center gap-2 rounded-[20px] bg-iris-50 p-4 text-[15px] text-iris-700">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin"/>
              Sending your email to {c.supplier}. You can carry on, this finishes by itself.</p>
          ) : status === "sent" ? (
            <div className="rounded-[20px] bg-emerald-50 p-4 text-[15px] text-emerald-800">
              <p className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-5 w-5 shrink-0"/> Email sent to {c.supplier}</p>
              <p className="mt-1">&ldquo;{latest.subject}&rdquo; went to {latest.to_address}{latest.sent_at ? ` on ${shortDate(latest.sent_at)}` : ""}. Their reply will show in this case.</p>
            </div>
          ) : (
            <p className="flex items-start gap-2 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> The email did not go{latest.error ? `: ${latest.error}` : ""}. Write it again to retry.</p>
          )}
          {status !== "sending" && (
            <div className="mt-3"><Button onClick={() => setHanded(null)}><Mail className="h-4 w-4"/> Write another email</Button></div>)}
        </div>);
    }

    if (!open) {
        return (<div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => start("enquiry")}>
              {drafting === "enquiry" ? <Loader2 className="h-4 w-4 animate-spin"/> : <Mail className="h-4 w-4"/>}
              {sent ? "Write again" : "Write the email"}</Button>
            {sent > 0 && (<>
              <Button onClick={() => start("follow_up")}>
                {drafting === "follow_up" ? <Loader2 className="h-4 w-4 animate-spin"/> : <Clock className="h-4 w-4"/>} Follow-up</Button>
              <Button onClick={() => start("cancellation")}>
                {drafting === "cancellation" ? <Loader2 className="h-4 w-4 animate-spin"/> : <X className="h-4 w-4"/>} Cancellation</Button>
            </>)}
          </div>
          {failed && (
            <p className="mt-3 flex items-start gap-2 rounded-[20px] bg-rose-50 p-4 text-[15px] text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> {failed}</p>)}
        </div>);
    }

    return (<div className="rounded-[20px] bg-ink-50 p-4">
      <Field label="To"><input className={inputClass} value={c.supplier_email || "no email saved"} readOnly/></Field>
      <Field label="Subject" required><input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)}/></Field>
      <Field label="Message" required><textarea className={inputClass} rows={12} value={body} onChange={(e) => setBody(e.target.value)}/></Field>
      <p className="mb-3 text-sm text-ink-500">The supplier replies in their own inbox. Nothing asks them to log in.</p>
      <div className="flex gap-2">
        <Button variant="primary" disabled={!subject.trim() || !body.trim()}
          onClick={() => {
              /*
               * Hands the message over and gets out of the way.
               *
               * Sending means a real conversation with Gmail - connect, handshake, sign in, deliver - and
               * that takes a second or two whatever we do. Waiting for it with the editor open and every
               * button dead made the app feel broken. So the editor closes at once and the rest of the
               * screen stays usable; the result still arrives as a message, and the history is reloaded
               * either way. If it fails the editor comes back with the wording intact, because losing a
               * message somebody just wrote would be far worse than a slow send.
               */
              const payload = { subject, body, purpose, approvedBy: "Manager" };
              setOpen(false);
              setFailed(null);
              setSending(true);
              setHanded(payload);
              Promise.resolve(onSend(c.case_id, payload))
                  .then((ok) => { if (!ok) { setHanded(null); setOpen(true); setFailed("The email did not go. Check the message above and try again."); } })
                  .finally(() => setSending(false));
          }}>
          <Send className="h-4 w-4"/> Approve and send</Button>
        <Button onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>);
}

/* ---------------------------------------------------------------- one email AURA sent */
/**
 * One message in the history, folded shut.
 *
 * A case can collect several emails - the first enquiry, a chase, a cancellation - and a manager reading a
 * supplier's reply needs to know which of them it answers. Showing every message in full would bury the
 * case, so each is one line until it is opened.
 */
/** A send that has not finished after two minutes never will (the server stopped before sending it). */
function stuck(e) {
    if (e.status !== "draft" || !e.created_at) return false;
    const at = Date.parse(String(e.created_at).replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));

    return Number.isFinite(at) && Date.now() - at > 2 * 60 * 1000;
}

function SentEmail({ e }) {
    const [open, setOpen] = useState(false);
    const notSent = stuck(e);
    const failed = e.status === "failed" || notSent;

    return (<div className={`mb-2 rounded-[20px] p-4 ${failed ? "bg-rose-50" : "bg-ink-50"}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-3 text-left">
        <Mail className={`mt-1 h-4 w-4 shrink-0 ${failed ? "text-red-500" : "text-iris-600"}`}/>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-ink-900">{e.subject}</span>
          <span className="block text-sm text-ink-500">
            {/* a row sits at "draft" only between pressing send and the mail server accepting it */}
            {e.to_address} · {e.status === "sent" ? `sent ${shortDate(e.sent_at)}`
                : notSent ? "not sent" : e.status === "draft" ? "sending..." : e.status}
            {e.approved_by ? ` · approved by ${e.approved_by}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-iris-600">{open ? "Hide" : "Read it"}</span>
      </button>
      {e.error && <p className="mt-1 text-sm text-red-600">{e.error}</p>}
      {open && (
        <pre className="mt-3 whitespace-pre-wrap rounded-2xl bg-white p-3 font-sans text-[15px] leading-relaxed text-ink-700">{e.body}</pre>)}
    </div>);
}

/* ---------------------------------------------------------------- one history, not three */
/**
 * Everything that happened on the case, in one list.
 *
 * What was recorded, what was emailed and what the supplier wrote back used to be three separate lists, so
 * an email appeared twice - once as an event saying it was sent, once in its own section - and neither told
 * you the order things happened in. One timeline, oldest first, with emails you can open.
 *
 * The event AURA logs when it sends an email is dropped here, because the email itself is in the list and
 * says more. Everything else it logs is kept.
 */
function Timeline({ c }) {
    const stamp = (v) => (v ? new Date(v).getTime() || 0 : 0);

    /*
     * What is left out, and why.
     *
     * The supplier's reply is already shown in full in its own section, where the manager reads it and
     * acts on it. Repeating the whole message here, next to an event that quotes it again, made the
     * history three copies of the same paragraph. So replies appear as one line, the event that quotes
     * them is trimmed to its first clause, and the duplicate the backend writes for every commitment is
     * dropped. What stays is the shape of what happened, which is what a history is for.
     */
    const trim = (t) => {
        const s = (t || "").split(/\s+-\s+Option\s+\d/i)[0].trim();

        return s.length > 110 ? `${s.slice(0, 110)}...` : s;
    };

    const seen = new Set();
    const rows = [
        ...(c.events || [])
            .filter((e) => !/^(enquiry|follow_up|cancellation) to /i.test(e.detail || ""))
            .filter((e) => {
                const key = trim(e.detail || e.action);
                if (seen.has(key)) return false;
                seen.add(key);

                return true;
            })
            .map((e) => ({ id: `e${e.event_id}`, at: e.at, kind: "event", text: trim(e.detail || e.action), who: e.actor })),
        ...(c.emails || []).map((e) => ({
            id: `m${e.email_id}`, at: e.sent_at || e.created_at, kind: "email", email: e, who: e.approved_by,
        })),
        ...(c.replies || []).map((r) => ({
            id: `r${r.reply_id}`, at: r.received_at || r.created_at, kind: "reply",
            text: `${r.from_address} replied`, who: null,
        })),
    ].sort((a, b) => stamp(a.at) - stamp(b.at));

    return (<div className="grid gap-2">
      {rows.map((r) => (r.kind === "email"
          ? <SentEmail key={r.id} e={r.email}/>
          : (<div key={r.id} className="rounded-[20px] bg-ink-50 px-4 py-3">
              <div className="flex flex-wrap justify-between gap-3">
                <span className="text-[15px] font-semibold text-ink-900">{r.text}</span>
                <span className="text-sm text-ink-500">{r.at ? shortDate(r.at) : ""}{r.who ? ` · ${r.who}` : ""}</span>
              </div>
              {r.body && <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-white p-3 font-sans text-[15px] leading-relaxed text-ink-700">{r.body}</pre>}
            </div>)))}
    </div>);
}

/* ---------------------------------------------------------------- replies AURA read out of the mailbox */
const CONFIDENCE = {
    high: ["green", "Looks clear"],
    medium: ["amber", "Check it"],
    low: ["red", "Read this one yourself"],
};

const RESPONSE_LABEL = {
    replace: "They will replace", collect: "They will collect", both: "Replace and collect",
    credit_note: "Credit note or refund", unable: "They cannot", refused: "They refuse", other: "Something else",
};

/**
 * A supplier reply AURA found in the mailbox, with what it made of it.
 *
 * It is shown as a suggestion and nothing more. "Use this reply" only opens the form below with the fields
 * filled in; the manager still reads the email, corrects anything wrong and presses save. A machine reading
 * a human's email gets it wrong often enough that booking a date unseen would be reckless.
 */
function InboxReply({ c, r, busy, onUse, onIgnore }) {
    const s = r.suggestion || {};
    const [tone, label] = CONFIDENCE[s.confidence] || CONFIDENCE.low;
    const done = r.status !== "suggested";

    return (<div className={`mb-3 rounded-[20px] p-4 ${done ? "bg-ink-50" : "bg-white ring-1 ring-iris-300"}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Inbox className="h-4 w-4 text-iris-600"/>
        <span className="font-bold text-ink-900">{r.from_address}</span>
        {r.received_at && <span className="text-sm text-ink-500">{shortDate(r.received_at)}</span>}
        {done
            ? <StatusBadge tone="slate" label={r.status === "recorded" ? "recorded" : "not an answer"}/>
            : <StatusBadge tone={tone} label={label}/>}
      </div>

      <pre className="mb-3 whitespace-pre-wrap rounded-2xl bg-ink-50 p-3 font-sans text-[15px] leading-relaxed text-ink-700">{r.body}</pre>

      {!done && (<>
        <dl className="mb-3 grid gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
          <div className="flex justify-between gap-3"><dt className="text-ink-500">AURA reads this as</dt>
            <dd className="font-semibold text-ink-900">{RESPONSE_LABEL[s.response] || "not sure"}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink-500">Date promised</dt>
            <dd className="font-semibold text-ink-900">{s.promised_date ? shortDate(s.promised_date) : "none found"}</dd></div>
        </dl>
        {(s.reasons || []).length > 0 && (
          <ul className="mb-3 list-disc pl-5 text-sm text-ink-500">
            {s.reasons.map((x, i) => <li key={i}>{x}</li>)}
          </ul>)}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy} onClick={() => onUse(r)}>
            <Pencil className="h-4 w-4"/> Use this reply</Button>
          <Button disabled={busy} onClick={() => onIgnore(c.case_id, r.reply_id)}>
            <X className="h-4 w-4"/> Not an answer</Button>
        </div>
      </>)}
    </div>);
}

/* ---------------------------------------------------------------- typing in the supplier's reply */
function ResponseStep({ c, busy, onRecord, seed, onSeedUsed }) {
    const [open, setOpen] = useState(false);
    const [response, setResponse] = useState("replace");
    const [remarks, setRemarks] = useState("");
    const [rows, setRows] = useState([]);
    const [fromReply, setFromReply] = useState(null);
    const damaged = c.case_type === "damaged";

    const options = damaged ? RESPONSES : [
        ["replace", "Will deliver the outstanding quantity", ["remaining_delivery"]],
        ["unable", "Cannot deliver the outstanding quantity", []],
        ["refused", "Refuses to deliver or refund", []],
        ["other", "Something else", []],
    ];

    const pick = (v) => {
        setResponse(v);
        const kinds = (options.find((o) => o[0] === v) || [])[2] || [];
        setRows(kinds.map((k) => ({ kind: k, quantity: String(openQty(c)), promised_date: "" })));
    };
    const setRow = (i, k, v) => setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

    /**
     * Fills the form from a reply AURA read in. Everything it sets stays editable, and a suggestion the
     * case does not offer (a credit note on a short delivery, say) falls back to the first real option
     * rather than leaving the form in a state that cannot be saved.
     */
    useEffect(() => {
        if (!seed) return;
        const s = seed.suggestion || {};
        const v = options.some((o) => o[0] === s.response) ? s.response : options[0][0];
        const kinds = (options.find((o) => o[0] === v) || [])[2] || [];
        setOpen(true);
        setFromReply(seed);
        setResponse(v);
        setRows(kinds.map((k) => ({
            kind: k,
            quantity: String(s.quantity ?? openQty(c)),
            promised_date: s.promised_date || "",
        })));
        setRemarks(seed.body || "");
        onSeedUsed?.();
    }, [seed]);   // eslint-disable-line react-hooks/exhaustive-deps

    if (!open) {
        return (<Button variant="primary" disabled={busy} onClick={() => { setOpen(true); pick(options[0][0]); }}>
          <Pencil className="h-4 w-4"/> Record the supplier's reply</Button>);
    }

    return (<div className="rounded-[20px] bg-ink-50 p-4">
      <p className="mb-3 text-sm text-ink-500">
        {fromReply
            ? "Filled in from their email. Check every field and change anything that is wrong - nothing is saved until you press save."
            : "Read their email in your own inbox, then type what they said."}</p>
      <div className="mb-4 grid gap-2">
        {options.map(([v, label]) => (
          <button key={v} type="button" onClick={() => pick(v)}
            className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left text-[15px] transition-colors ${response === v ? "bg-gradient-to-r from-iris-600 to-iris-500 font-semibold text-white" : "bg-white text-ink-700 hover:bg-ink-100"}`}>
            <span className={`h-4 w-4 shrink-0 rounded-full border-2 ${response === v ? "border-white bg-white/30" : "border-ink-300"}`}/>
            {label}
          </button>))}
      </div>

      {rows.map((r, i) => (<div key={i} className="mb-3 grid gap-3 sm:grid-cols-2">
        <Field label={`${KINDS[r.kind]} quantity`} required>
          <input className={inputClass} type="number" min="0" value={r.quantity} onChange={(e) => setRow(i, "quantity", e.target.value)}/>
        </Field>
        <Field label="Date they promised">
          <input className={inputClass} type="date" min={tomorrow()} value={r.promised_date} onChange={(e) => setRow(i, "promised_date", e.target.value)}/>
          {!r.promised_date && <p className="mt-1.5 text-sm text-amber-600">
            No date in their email? Leave this empty and save. Then send a Follow-up email asking when they will deliver.</p>}
        </Field>
      </div>))}

      <Field label="Their words, or anything worth keeping">
        <textarea className={inputClass} rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)}
          placeholder="Paste the useful part of their email."/>
      </Field>

      {(response === "unable" || response === "refused") &&
        <p className="mb-3 text-sm text-amber-600">This goes to the owner to decide what happens to the balance.</p>}

      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || rows.some((r) => !Number(r.quantity))}
          onClick={async () => {
              const ok = await onRecord(c.case_id, {
                  response, remarks, recordedBy: "Manager", replyId: fromReply?.reply_id || null,
                  commitments: rows.map((r) => ({ kind: r.kind, quantity: Number(r.quantity), promised_date: r.promised_date || null })),
              });
              if (ok) { setOpen(false); setFromReply(null); }
          }}>{busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>} Save the reply</Button>
        <Button onClick={() => { setOpen(false); setFromReply(null); }}>Cancel</Button>
      </div>
    </div>);
}

/* ---------------------------------------------------------------- one promise */
function Commitment({ c, k, busy, on }) {
    const [mode, setMode] = useState(null);
    const [reason, setReason] = useState("");
    const [qty, setQty] = useState(String(k.quantity_left));
    const [rejected, setRejected] = useState("0");
    const live = ["pending", "accepted", "partially_fulfilled"].includes(k.status);
    const tone = k.status === "fulfilled" ? "green" : k.status === "cancelled" ? "slate" : k.overdue_days > 0 ? "red" : "blue";
    const label = { pending: "not accepted", accepted: "agreed", partially_fulfilled: "part done", fulfilled: "done", cancelled: "cancelled" }[k.status];

    return (<div className={`mb-3 rounded-[20px] p-4 ${k.overdue_days > 0 ? "bg-rose-50" : "bg-ink-50"}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold text-ink-900">{KINDS[k.kind]}</p>
        <StatusBadge tone={tone} label={label}/>
      </div>
      <p className="mt-1 text-sm text-ink-500">
        {num(k.quantity_promised)} promised{k.promised_date ? ` by ${shortDate(k.promised_date)}` : ", no date"}
        {k.quantity_fulfilled > 0 ? ` · ${num(k.quantity_fulfilled)} actually done` : ""}
        {k.quantity_rejected > 0 ? ` · ${num(k.quantity_rejected)} rejected again` : ""}
        {k.overdue_days > 0 ? ` · ${k.overdue_days} day(s) overdue` : ""}
      </p>
      {live && !k.promised_date && <p className="mt-1 text-sm text-amber-600">
        No date promised yet. Send a Follow-up email to ask when they will deliver.</p>}
      {k.cancel_reason && <p className="mt-1 text-sm text-ink-500">Cancelled: {k.cancel_reason}</p>}

      {live && !mode && (<div className="mt-3 flex flex-wrap gap-2">
        {k.status === "pending" && <Button disabled={busy} onClick={() => on.acceptDate(c.case_id, k.commitment_id)}><Check className="h-4 w-4"/> Accept the date</Button>}
        <Button disabled={busy} onClick={() => setMode("fulfil")}><PackageCheck className="h-4 w-4"/> {k.kind === "collection" ? "They collected it" : "It arrived"}</Button>
        <Button disabled={busy} onClick={() => setMode("cancel")}><X className="h-4 w-4"/> Cancel</Button>
      </div>)}

      {mode === "cancel" && (<div className="mt-3">
        <Field label="Why? It is kept with the case, and it does not cancel the purchase order." required>
          <textarea className={inputClass} rows={2} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="We require this stock urgently and cannot wait until the proposed date."/>
        </Field>
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy || !reason.trim()}
            onClick={async () => { const ok = await on.cancelDate(c.case_id, k.commitment_id, reason); if (ok) setMode(null); }}>Cancel the arrangement</Button>
          <Button onClick={() => setMode(null)}>Back</Button>
        </div>
      </div>)}

      {mode === "fulfil" && (<div className="mt-3">
        {k.kind !== "collection" && <p className="mb-3 text-sm text-ink-500">Record the new goods receipt first, then put the accepted quantity here.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={k.kind === "collection" ? "Collected" : "Accepted"}>
            <input className={inputClass} type="number" min="0" max={k.quantity_left} value={qty} onChange={(e) => setQty(e.target.value)}/>
          </Field>
          {k.kind !== "collection" && <Field label="Damaged again">
            <input className={inputClass} type="number" min="0" value={rejected} onChange={(e) => setRejected(e.target.value)}/>
          </Field>}
        </div>
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy}
            onClick={async () => { const ok = await on.fulfil(c.case_id, k.commitment_id, { quantity: Number(qty) || 0, quantityRejected: Number(rejected) || 0, by: "Manager" }); if (ok) setMode(null); }}>
            Save what happened</Button>
          <Button onClick={() => setMode(null)}>Back</Button>
        </div>
      </div>)}
    </div>);
}

/* ---------------------------------------------------------------- goods being held */
function Blocked({ c, b, busy, on }) {
    const [open, setOpen] = useState(false);
    const [qty, setQty] = useState(String(b.quantity_left));
    const [status, setStatus] = useState("returned");
    const done = { returned: "Went back to the supplier", scrapped: "Thrown away", written_off: "Written off" };
    return (<div className="mb-3 rounded-[20px] bg-ink-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-bold text-ink-900">{num(b.quantity_left > 0 ? b.quantity_left : b.quantity)} {b.item_name}</p>
          <p className="text-sm text-ink-500">
            {b.quantity_left > 0
                ? `${b.reason === "wrong_brand" ? "Wrong brand" : "Damaged"} · held apart, not stock${b.value !== null ? ` · ${inr(b.value)}` : ""}`
                : `${done[b.status] || "Dealt with"} · never became stock`}
          </p>
        </div>
        {b.quantity_left > 0 && !open && <Button disabled={busy} onClick={() => setOpen(true)}>Record what happened</Button>}
      </div>
      {open && (<div className="mt-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Quantity"><input className={inputClass} type="number" min="0" max={b.quantity_left} value={qty} onChange={(e) => setQty(e.target.value)}/></Field>
          <Field label="What happened">
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="returned">Went back to the supplier</option>
              <option value="scrapped">Thrown away</option>
              <option value="written_off">Written off</option>
            </select>
          </Field>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy}
            onClick={async () => { const ok = await on.clearBlocked(c.case_id, b.blocked_id, { quantity: Number(qty) || 0, status, by: "Manager" }); if (ok) setOpen(false); }}>Save</Button>
          <Button onClick={() => setOpen(false)}>Back</Button>
        </div>
      </div>)}
    </div>);
}

/* ---------------------------------------------------------------- the whole case, in the drawer */
function CaseDrawer({ c, busy, on, onClose }) {
    const [closing, setClosing] = useState(false);
    const [closeReason, setCloseReason] = useState("");
    const [escalating, setEscalating] = useState(false);
    const [note, setNote] = useState("");
    // the reply the manager chose to work from, handed to the form below to fill in
    const [seed, setSeed] = useState(null);
    const damaged = c.case_type === "damaged";

    /**
     * Fetches the whole case the moment the drawer shows one it only has a summary of.
     *
     * The list behind this drawer is loaded in a short form that leaves out the emails, the held stock, the
     * history and the replies - sending all of that for every case would make the list crawl. So opening a
     * case straight from the list used to show an "Email the supplier" button and no sign of the three
     * emails already sent. It also puts the detail back after a background check reloads the list.
     */
    useEffect(() => {
        if (!c.emails) on.refresh?.(c.case_id);
    }, [c.case_id, c.emails]);   // eslint-disable-line react-hooks/exhaustive-deps

    // True once the whole case has arrived. Until then the drawer shows the figures and says it is still
    // loading, rather than rendering the half of the case it happens to have - which made "Write again"
    // read "Write the email" and hid three sent emails, both of which are simply wrong.
    const full = Array.isArray(c.emails);
    const blockers = c.close_blockers || [];
    const canRecord = c.status !== "closed" && c.status !== "with_owner" && (c.emails || []).some((e) => e.status === "sent");

    /*
     * Sending to the owner and closing are steps of their own.
     *
     * They used to open inside the case, below everything else, so pressing the button at the bottom
     * appeared to do nothing - the form had opened somewhere above, out of sight, among eight other
     * sections. A step that asks one question shows that question and nothing else.
     */
    if (escalating || closing) {
        const ending = closing;

        return (<Drawer open title={c.case_number}
          subtitle={<StatusBadge tone="violet" label={ending ? "Closing the case" : "Sending to the owner"}/>}
          onClose={onClose}>
          <Section title={ending ? "Close the case" : "Send to the owner"}>
            <p className="mb-4 text-[15px] text-ink-500">
              {ending
                  ? "Everything is settled. Write one line saying how, and the case is done."
                  : "The owner decides what happens to the money. Say what you need from them."}</p>

            <Field label={ending ? "How was it resolved? Optional, kept with the case." : "What do you want the owner to decide?"}>
              <textarea className={inputClass} rows={3}
                value={ending ? closeReason : note}
                onChange={(e) => (ending ? setCloseReason(e.target.value) : setNote(e.target.value))}
                placeholder={ending
                    ? "Damaged goods collected on 9 Dec and credit note CN-0231 received."
                    : "Supplier cannot replace the 5 damaged units. Please decide whether to take a credit note."}/>
            </Field>

            <div className="flex gap-2">
              {/* The note is worth having but not worth blocking on, so a blank one gets a plain default. */}
              <Button variant="primary" disabled={busy}
                onClick={async () => {
                    const ok = ending
                        ? await on.close(c.case_id, closeReason.trim() || "Settled and closed by the manager.")
                        : await on.escalate(c.case_id, note);
                    if (ok) { setClosing(false); setEscalating(false); }
                }}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>}
                {ending ? "Close the case" : "Send to the owner"}</Button>
              <Button onClick={() => { setClosing(false); setEscalating(false); }}>
                <ArrowLeft className="h-4 w-4"/> Back to the case</Button>
            </div>
          </Section>
        </Drawer>);
    }

    /*
     * Handed over means handed over: the manager gets no buttons on a case that is the owner's now.
     * A disabled Close button on somebody else's work only invites a manager to keep pressing it.
     */
    return (<Drawer
      open
      title={c.case_number}
      subtitle={<StatusBadge tone={TONE[c.status]} label={STATUS[c.status]}/>}
      onClose={onClose}
      footer={c.status !== "closed" && c.status !== "with_owner" && (<>
        <Button onClick={() => { setEscalating(true); setClosing(false); }}>
          <ArrowRight className="h-4 w-4"/> Send to the owner</Button>
        <Button variant={blockers.length ? undefined : "primary"} disabled={blockers.length > 0}
          onClick={() => { setClosing(true); setEscalating(false); }}>
          {blockers.length ? <Lock className="h-4 w-4"/> : <Check className="h-4 w-4"/>} Close the case</Button>
      </>)}
    >
      <Section title={damaged ? "What was rejected" : "What is missing"}>
        <DetailList items={[
          ["Supplier", c.supplier],
          ["Purchase order", c.po_number],
          ["Product", c.item_name],
          ["Ordered", num(c.quantity_ordered)],
          ["Received", num(c.quantity_received)],
          ["Accepted", num(c.quantity_accepted)],
          ...(c.quantity_damaged > 0 ? [["Rejected at inspection", num(c.quantity_damaged)]] : []),
          ...(c.quantity_outstanding > 0 ? [["Outstanding", num(c.quantity_outstanding)]] : []),
          ["Billed", num(c.quantity_invoiced)],
          ...(c.invoice_number ? [["Bill held", c.invoice_number]] : []),
          ...(c.inspection_note ? [["Inspection note", c.inspection_note]] : []),
          ...(c.supplier_remarks ? [["Supplier said", c.supplier_remarks]] : []),
          ...(c.owner_reason ? [["Owner's decision", c.owner_reason]] : []),
          ...(c.settlement_type ? [[c.settlement_type === "credit_note" ? "Credit note" : c.settlement_type === "refund" ? "Refund" : "Money",
              c.settlement_type === "none" ? "No adjustment due" : `${c.settlement_reference} · ${inr(c.settlement_amount)}`]] : []),
        ]}/>
      </Section>

      {!c.mail_enabled && c.status !== "closed" && (
        <p className="mb-5 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
          Email sending is switched off, so nothing can go to the supplier yet.
          Set OCR_MAIL_ENABLED=true in backend/.env.
        </p>)}

      {!full && (
        <p className="mb-5 flex items-center gap-2 rounded-[20px] bg-ink-50 p-4 text-[15px] text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin"/> Loading the emails, the history and anything the
          supplier has sent back...</p>)}

      {full && c.status !== "closed" && (
        <Section title="Email the supplier">
          <EmailStep c={c} busy={busy} onDraft={on.draftEmail} onSend={on.sendEmail}/>
        </Section>)}

      {(c.replies || []).length > 0 && (
        <Section title="Replies from the supplier">
          <p className="mb-3 text-sm text-ink-500">
            Read out of the mailbox and matched to this case. Nothing here has changed the case:
            check each one, then record it.</p>
          {c.replies.map((r) => (
            <InboxReply key={r.reply_id} c={c} r={r} busy={busy} onUse={setSeed} onIgnore={on.ignoreReply}/>))}
        </Section>)}

      {canRecord && (
        <Section title="What the supplier said">
          <ResponseStep c={c} busy={busy} onRecord={on.recordResponse}
            seed={seed} onSeedUsed={() => setSeed(null)}/>
        </Section>)}

      {(c.commitments || []).length > 0 && (
        <Section title="What they promised">
          <p className="mb-3 text-sm text-ink-500">Collection and replacement are tracked separately, so one can be finished while the other is still open.</p>
          {c.commitments.map((k) => <Commitment key={k.commitment_id} c={c} k={k} busy={busy} on={on}/>)}
        </Section>)}

      {(c.blocked_stock || []).length > 0 && (
        <Section title="Goods being held">
          <p className="mb-3 text-sm text-ink-500">These failed inspection. They are not stock, cannot be sold, and are not counted as available.</p>
          {c.blocked_stock.map((b) => <Blocked key={b.blocked_id} c={c} b={b} busy={busy} on={on}/>)}
        </Section>)}

      {/*
        * One line saying what this case is waiting on, and who has to do it.
        *
        * Without it a manager who had done everything asked of them was left looking at a disabled Close
        * button with no idea whose turn it was - especially after sending it to the owner, where the next
        * move happens on the Owner view at the top of the screen, not here.
        */}
      {c.status === "with_owner" && (
        <p className="mb-5 flex items-start gap-2 rounded-[20px] bg-iris-50 p-4 text-[15px] text-iris-600">
          <Check className="mt-0.5 h-4 w-4 shrink-0"/>
          <span><strong>Handed to the owner - your part is done.</strong> The money decision is theirs, so
            this case has left your open work. It is waiting on the <strong>Owner</strong> view at the top
            of the screen, and it is marked solved once they have settled it.</span>
        </p>)}

      {blockers.length > 0 && c.status !== "closed" && c.status !== "with_owner" && (
        <p className="mb-5 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
          <strong>Not ready to close.</strong> {blockers.join(" ")}
        </p>)}

      {blockers.length === 0 && c.status !== "closed" && c.status !== "with_owner" && (
        <p className="mb-5 flex items-start gap-2 rounded-[20px] bg-emerald-50 p-4 text-[15px] text-green-700">
          <Check className="mt-0.5 h-4 w-4 shrink-0"/>
          <span><strong>Everything is settled.</strong> Press <strong>Close the case</strong> at the bottom
            to finish it, and the bill is released for payment.</span>
        </p>)}

      {c.closed_reason && <p className="mb-5 rounded-[20px] bg-emerald-50 p-4 text-[15px] text-emerald-700">Closed: {c.closed_reason}</p>}

      {((c.events || []).length + (c.emails || []).length + (c.replies || []).length) > 0 && (
        <Section title="History">
          <p className="mb-3 text-sm text-ink-500">
            Everything that has happened on this case, oldest first. Open an email to read exactly what the
            supplier was told.</p>
          <Timeline c={c}/>
        </Section>)}
    </Drawer>);
}

/* ---------------------------------------------------------------- the screen */
export default function DeliveriesPage({ cases, candidates, loading, busy, message, on, selectedId, onSelect }) {
    const [filter, setFilter] = useState("open");
    const [drawerId, setDrawerId] = useState(null);
    const active = FILTERS.find((f) => f.value === filter) || FILTERS[0];
    const rows = cases.filter(active.test);
    const sel = cases.find((c) => c.case_id === drawerId) || null;

    // The manager's own work: not finished, and not sitting with the owner. A case handed over is counted
    // separately, because telling a manager they are "following up" something they cannot touch is wrong.
    const open = cases.filter((c) => c.status !== "closed" && c.status !== "with_owner");
    const withOwner = cases.filter((c) => c.status === "with_owner");
    const solved = cases.filter((c) => c.status === "closed");
    const overdue = open.filter((c) => c.overdue_days > 0);
    // Everything being held, whether or not a case has been opened for it yet. Goods are quarantined the
    // moment they fail inspection at the goods receipt, which is before anybody raises a case - counting
    // only what hangs off a case would show "nothing being held" while units sit in the back room.
    const heldRows = on.blocked || [];
    const held = heldRows.length
        ? heldRows.reduce((t, b) => t + b.quantity_left, 0)
        : cases.reduce((t, c) => t + (c.blocked_stock || []).reduce((s, b) => s + b.quantity_left, 0), 0);
    const todo = candidates.filter((c) => !c.within_tolerance);
    const damagedCases = open.filter((c) => c.case_type === "damaged").length;

    /**
     * Checking the mailbox on a timer is OFF, and that is deliberate.
     *
     * php artisan serve answers one request at a time. Reading a mailbox means opening a connection to the
     * mail server and waiting on it, which takes seconds - and while that is happening every other click
     * in the app queues behind it. A check once a minute therefore froze the screen at random, and a
     * manager pressing a button in one of those windows saw it hang for no reason they could see.
     *
     * So the button beside the heading is how a person checks, and `php artisan ocr:check-replies`, run by
     * the scheduler, is how it happens unattended - in its own process, where waiting on a mail server
     * costs nobody anything. Turning this on only makes sense behind a web server that handles requests
     * side by side.
     */
    const AUTO_CHECK_MINUTES = 0;

    useEffect(() => {
        if (!on.checkReplies || AUTO_CHECK_MINUTES <= 0) return undefined;
        const tick = () => { if (!document.hidden) on.checkReplies({ quiet: true }); };
        const timer = setInterval(tick, AUTO_CHECK_MINUTES * 60000);

        return () => clearInterval(timer);
    }, []);   // eslint-disable-line react-hooks/exhaustive-deps

    return (<>
      <PageHead
        title="Deliveries"
        subtitle="Goods that arrived damaged, and goods that did not arrive. The bill stays on hold until it is sorted."
        actions={on.checkReplies && (
          <Button className="px-5 py-3" disabled={on.checking} onClick={() => on.checkReplies()}>
            {on.checking ? <Loader2 className="h-4 w-4 animate-spin"/> : <RefreshCw className="h-4 w-4"/>}
            {on.checking ? " Reading the mailbox..." : " Check for replies"}
          </Button>)}
      />

      <StatRow>
        <StatCard label="Needs a case" icon={AlertTriangle} tone="red" value={todo.length}
          unit={todo.length === 1 ? "problem" : "problems"} note={todo.length ? "Nobody has contacted the supplier yet" : "All contacted"}/>
        <StatCard label="Being followed up" icon={Truck} value={open.length} unit={open.length === 1 ? "case" : "cases"}
          note={open.length ? `${damagedCases} damaged, ${open.length - damagedCases} not received` : "Nothing open"}>
          <Split parts={[
            { label: "Damaged", value: damagedCases, className: "bg-rose-400" },
            { label: "Not received", value: open.length - damagedCases, className: "bg-amber-400" },
          ]}/>
        </StatCard>
        <StatCard label="Past the promised date" icon={Clock} tone="amber" value={overdue.length}
          unit={overdue.length === 1 ? "case" : "cases"} note={overdue.length ? "Send a follow-up email" : "Nothing overdue"}/>
        <StatCard label="Handed to the owner" icon={ArrowRight} tone="violet" value={withOwner.length}
          unit={withOwner.length === 1 ? "case" : "cases"}
          note={withOwner.length
              ? "Waiting on their decision - nothing for you to do"
              : (solved.length ? `${solved.length} solved so far` : "Nothing handed over")}/>
        <StatCard label="Held, cannot be sold" icon={PackageX} value={num(held)} unit="units"
          note={held ? "Rejected goods, never counted as stock" : "Nothing being held"}/>
      </StatRow>

      {message && (<div className={`mb-5 rounded-[20px] p-5 text-[15px] ${message.type === "ok" ? "bg-white text-ink-700" : "bg-rose-50 text-rose-700"}`}>
        {message.text}</div>)}

      <div className="mb-5">
        <Candidates candidates={candidates} busy={busy}
          onOpen={async (c) => { const x = await on.open(c, c.invoice_id); if (x) { onSelect(x.case_id); setDrawerId(x.case_id); } }}/>
      </div>

      <Board
        title="All cases"
        filters={<FilterPills label="Filter by status" value={filter} onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: cases.filter(f.test).length }))}/>}
        list={{ loading, error: null, offline: false }}
        rows={rows}
        rowKey={(c) => c.case_id}
        onOpen={(c) => onSelect(c.case_id)}
        emptyTitle="No cases here"
        emptyText="A case starts from the list above, or from a bill that is on hold."
        row={(c) => ({
            name: c.supplier,
            sub: `${c.case_number} · ${c.item_name}`,
            value: c.open_value === null ? `${num(openQty(c))} units` : inr(c.open_value),
            badge: <StatusBadge dark tone={c.overdue_days > 0 ? "red" : TONE[c.status]}
              label={c.overdue_days > 0 ? `${c.overdue_days}d overdue` : STATUS[c.status]}/>,
        })}
        detail={(c) => (<>
          <PanelHead
            over={<span className="font-semibold">{c.case_number} · {c.po_number}</span>}
            badges={<StatusBadge dark tone={c.case_type === "damaged" ? "red" : "amber"} label={c.case_type === "damaged" ? "damaged" : "not received"}/>}
            title={`${num(openQty(c))} ${c.item_name}`}
          />
          <Tiles items={[
            ["Ordered", num(c.quantity_ordered)],
            ["Received", num(c.quantity_received)],
            [c.case_type === "damaged" ? "Rejected" : "Outstanding", num(openQty(c))],
            ["Worth", c.open_value === null ? "—" : inr(c.open_value)],
          ]}/>
          <Journey steps={STEPS} at={stepAt(c)} done={c.status === "closed"}/>
          <PanelFoot text={c.stage}>
            <PanelButton onClick={() => setDrawerId(c.case_id)}>Open the case</PanelButton>
          </PanelFoot>
        </>)}
      />

      {sel && <CaseDrawer c={sel} busy={busy} on={on} onClose={() => setDrawerId(null)}/>}
    </>);
}