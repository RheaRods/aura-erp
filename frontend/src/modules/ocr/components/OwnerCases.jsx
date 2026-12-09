import { useState } from "react";
import { Check, PackageX, Hourglass, Banknote, Loader2, AlertTriangle } from "lucide-react";
import { Button, Card, Field, inputClass, StatusBadge } from "@/modules/procurement/components/ui";
import { inr, num, shortDate } from "@/modules/procurement/utils/format";

/**
 * Delivery problems waiting for the OWNER: the decisions above the manager.
 * What happens to a balance the supplier cannot deliver, and credit notes or refunds.
 * AURA never changes a supplier's bill. A corrected bill is scanned again like any other, and a bill that was
 * already paid is corrected here rather than deleted or rejected.
 */
const DECISIONS = {
    short: [
        ["keep_waiting", "Keep waiting", "The balance stays open and the bill stays on hold"],
        ["pay_received", "Pay only for what arrived", "The supplier must send a corrected bill first"],
        ["close_balance", "Close the undelivered balance", "Only the balance, never the whole purchase order"],
        ["source_elsewhere", "Buy the balance from another supplier", "Procurement raises a new order"],
        ["reject", "Reject and dispute", "The supplier is told the reason"],
    ],
    damaged: [
        ["keep_waiting", "Keep waiting", "Give the supplier more time"],
        ["pay_received", "Pay only for the accepted goods", "The supplier must send a corrected bill first"],
        ["close_balance", "Write off the rejected goods", "Accept the loss and close the quantity"],
        ["reject", "Reject and dispute", "The supplier is told the reason"],
    ],
};
const MONEY = [
    ["credit_note", "Credit note", "Taken off what we owe"],
    ["refund", "Refund", "Money paid back to the shop"],
    ["none", "No adjustment due", "Nothing to recover"],
];
const KINDS = { replacement: "Replacement", collection: "Collection", remaining_delivery: "Rest of the delivery" };

/** One radio row, in the project's shape. */
function Choice({ value, current, title, sub, onPick }) {
    const on = value === current;
    return (<button type="button" onClick={() => onPick(value)}
      className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors ${on ? "bg-gradient-to-r from-iris-600 to-iris-500 text-white" : "bg-ink-50 text-ink-700 hover:bg-ink-100"}`}>
      <span className={`h-4 w-4 shrink-0 rounded-full border-2 ${on ? "border-white bg-white/30" : "border-ink-300"}`}/>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className={`block text-sm ${on ? "text-white/80" : "text-ink-500"}`}>{sub}</span>
      </span>
    </button>);
}

function OwnerCase({ c, busy, onDecide, onSettle }) {
    const damaged = c.case_type === "damaged";
    const [decision, setDecision] = useState(DECISIONS[c.case_type][0][0]);
    const [reason, setReason] = useState("");
    const [type, setType] = useState("credit_note");
    const [ref, setRef] = useState("");
    const [amount, setAmount] = useState(c.open_value === null ? "" : String(c.open_value));

    return (<div className="mb-3 rounded-[26px] bg-white p-5 md:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${damaged ? "bg-rose-50 text-rose-500" : "bg-amber-50 text-amber-600"}`}>
          {damaged ? <PackageX className="h-5 w-5"/> : <Hourglass className="h-5 w-5"/>}
        </span>
        <div className="min-w-0">
          <p className="text-xl font-bold tracking-tight text-ink-900">
            {num(damaged ? c.quantity_damaged : c.quantity_outstanding)} {c.item_name} {damaged ? "rejected" : "not delivered"}</p>
          <p className="text-sm text-ink-500">
            {c.supplier} · {c.case_number} · {c.po_number}{c.open_value !== null ? ` · ${inr(c.open_value)}` : ""}</p>
        </div>
      </div>

      <dl className="mb-4 grid gap-2">
        {[["Ordered, received, accepted", `${num(c.quantity_ordered)} / ${num(c.quantity_received)} / ${num(c.quantity_accepted)}`],
            ...(c.invoice_number ? [["Bill on hold", `${c.invoice_number} · ${num(c.quantity_invoiced)} billed`]] : []),
            ...(c.supplier_remarks ? [["Supplier said", c.supplier_remarks]] : []),
            ...(c.commitments || []).filter((k) => k.status !== "cancelled").map((k) => [
                KINDS[k.kind], `${num(k.quantity_promised)} by ${shortDate(k.promised_date)}${k.overdue_days > 0 ? ` · ${k.overdue_days} day(s) overdue` : ""}`]),
        ].map(([a, b]) => (
          <div key={a} className="flex flex-wrap justify-between gap-3 border-b border-ink-100 pb-2 text-[15px] last:border-0">
            <dt className="text-ink-500">{a}</dt><dd className="font-semibold text-ink-900">{b}</dd>
          </div>))}
      </dl>

      {c.payment_status === "paid" && (
        <p className="mb-4 flex items-start gap-2 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
          This bill has already been paid, so this is a correction. Do not delete or reject the bill.</p>)}

      <p className="mb-2 text-lg font-bold text-ink-900">What should happen to the balance?</p>
      <div className="mb-3 grid gap-2">
        {DECISIONS[c.case_type].map(([k, t, s]) => (
          <Choice key={k} value={k} current={decision} title={t} sub={s} onPick={setDecision}/>))}
      </div>
      <Field label="Reason (required, kept with the case)" required>
        <textarea className={inputClass} rows={2} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="Supplier confirmed they cannot supply before the season ends."/>
      </Field>
      <Button variant="primary" disabled={busy || !reason.trim()} onClick={() => onDecide(c.case_id, decision, reason)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>} Record the decision</Button>

      <p className="mb-2 mt-6 flex items-center gap-2 text-lg font-bold text-ink-900"><Banknote className="h-5 w-5"/> Money</p>
      <div className="mb-3 grid gap-2">
        {MONEY.map(([k, t, s]) => <Choice key={k} value={k} current={type} title={t} sub={s} onPick={setType}/>)}
      </div>
      {type !== "none" && (<div className="grid gap-3 sm:grid-cols-2">
        <Field label={type === "credit_note" ? "Credit note number" : "Refund reference"} required>
          <input className={inputClass} value={ref} onChange={(e) => setRef(e.target.value)}
            placeholder={type === "credit_note" ? "CN-0231" : "RF-0042"}/>
        </Field>
        <Field label="Amount">
          <input className={inputClass} type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)}/>
        </Field>
      </div>)}
      <Button variant="primary" disabled={busy || (type !== "none" && !ref.trim())}
        onClick={() => onSettle(c.case_id, { settlementType: type, reference: ref, amount: amount === "" ? null : Number(amount), recordedBy: "Owner" })}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>} Record the money</Button>
    </div>);
}

export default function OwnerCases({ cases, busy, onDecide, onSettle }) {
    if (!cases || cases.length === 0)
        return null;
    return (<Card title="Delivery problems" subtitle="Decisions that need you, not the manager.">
      <div className="p-5 pt-2">
        {cases.map((c) => <OwnerCase key={c.case_id} c={c} busy={busy} onDecide={onDecide} onSettle={onSettle}/>)}
      </div>
    </Card>);
}