import { useState } from "react";
import { Check, Ban, Clock, Wallet, BadgeCheck, PackageX } from "lucide-react";
import { Button, Card, Drawer, Section, DetailList, Field, inputClass, StatusBadge } from "@/modules/procurement/components/ui";
import {
    PageHead, StatRow, StatCard, Split, Board, FilterPills,
    PanelHead, Tiles, Journey, PanelFoot, PanelButton,
} from "@/modules/procurement/components/board";
import { inr, inrWhole, num, shortDate } from "@/modules/procurement/utils/format";
import OwnerCases from "../components/OwnerCases";
import ToleranceSettings from "../components/ToleranceSettings";

/**
 * The owner's view: only what needs the owner.
 * Bills the manager has fully checked, to approve; approved bills, to pay; and delivery problems where money
 * or an authority decision is involved. It reads the same bills as the manager's screen.
 */
const METHODS = ["Bank transfer", "UPI", "Cheque", "Cash"];
const today = () => new Date().toISOString().slice(0, 10);
const sum = (list) => list.reduce((t, i) => t + Number(i.total_amount || 0), 0);
const STEPS = ["Checked", "With owner", "Approved", "Paid"];
const STEP_AT = { awaiting_approval: 1, approved: 2, paid: 3 };
const TONE = { awaiting_approval: "violet", approved: "blue", paid: "green" };
const LABEL = { awaiting_approval: "to approve", approved: "to pay", paid: "paid" };
const FILTERS = [
    { value: "awaiting_approval", label: "To approve" },
    { value: "approved", label: "To pay" },
    { value: "paid", label: "Paid" },
];

/** The payment form, inside the drawer. */
function PayForm({ inv, busy, onPay, onDone }) {
    const [method, setMethod] = useState("Bank transfer");
    const [reference, setReference] = useState("");
    const [paidOn, setPaidOn] = useState(today());
    return (<div className="rounded-[20px] bg-ink-50 p-4">
      <p className="mb-3 text-[1.75rem] font-bold tracking-tight tabular-nums text-ink-900">{inr(inv.total_amount)}
        <span className="ml-2 text-[15px] font-medium text-ink-500">to {inv.supplier}</span></p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="How it is paid">
          <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="Paid on">
          <input className={inputClass} type="date" value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)}/>
        </Field>
      </div>
      <Field label="Reference (UTR or cheque number)">
        <input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optional"/>
      </Field>
      <Button variant="primary" disabled={busy} onClick={() => { onPay(inv, { method, reference, paidOn }); onDone(); }}>
        <Wallet className="h-4 w-4"/> Mark as paid</Button>
    </div>);
}

export default function OwnerPage({
    history, loading, message, onApprove, onReject, onPay,
    cases = [], casesBusy = false, caseMessage = null, onSettleCase, onDecideCase,
}) {
    const [filter, setFilter] = useState("awaiting_approval");
    const [drawerId, setDrawerId] = useState(null);

    const toApprove = history.filter((i) => i.payment_status === "awaiting_approval");
    const toPay = history.filter((i) => i.payment_status === "approved");
    const paid = history.filter((i) => i.payment_status === "paid")
        .sort((a, b) => String(b.paid_at).localeCompare(String(a.paid_at)));
    const bucket = { awaiting_approval: toApprove, approved: toPay, paid }[filter] || [];
    const sel = history.find((i) => i.id === drawerId) || null;

    return (<>
      <PageHead
        title="Approvals and payments"
        subtitle="Every bill here was checked by the manager against the purchase order and the goods received."
      />

      <StatRow>
        <StatCard label="Waiting for you" icon={Clock} tone="amber" value={toApprove.length}
          unit={toApprove.length === 1 ? "bill" : "bills"} note={toApprove.length ? inrWhole(sum(toApprove)) : "Nothing waiting"}>
          <Split parts={[
            { label: "To approve", value: toApprove.length, className: "bg-amber-400" },
            { label: "To pay", value: toPay.length, className: "bg-iris-500" },
            { label: "Paid", value: paid.length, className: "bg-emerald-400" },
          ]}/>
        </StatCard>
        <StatCard label="Approved, to pay" icon={Wallet} value={toPay.length} unit={toPay.length === 1 ? "bill" : "bills"}
          note={toPay.length ? inrWhole(sum(toPay)) : "Nothing to pay"}/>
        <StatCard label="Paid" icon={BadgeCheck} tone="green" value={inrWhole(sum(paid))}
          unit={paid.length === 1 ? "bill" : "bills"} note="Recorded by you"/>
        <StatCard label="Delivery problems" icon={PackageX} tone="red" value={cases.length}
          unit={cases.length === 1 ? "case" : "cases"} note={cases.length ? "Need your decision below" : "Nothing needs you"}/>
      </StatRow>

      {message && <div className="mb-5 rounded-[20px] bg-white px-5 py-4 text-[15px] text-ink-700">{message}</div>}
      {caseMessage && (<div className={`mb-5 rounded-[20px] px-5 py-4 text-[15px] ${caseMessage.type === "ok" ? "bg-white text-ink-700" : "bg-rose-50 text-rose-700"}`}>
        {caseMessage.text}</div>)}

      <Board
        title="Bills"
        filters={<FilterPills label="Filter by status" value={filter} onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: { awaiting_approval: toApprove, approved: toPay, paid }[f.value].length }))}/>}
        list={{ loading, error: null, offline: false }}
        rows={bucket}
        rowKey={(i) => i.id}
        onOpen={(i) => setDrawerId(i.id)}
        emptyTitle={filter === "awaiting_approval" ? "Nothing is waiting" : filter === "approved" ? "Nothing to pay" : "Nothing paid yet"}
        emptyText="Bills the manager sends for approval appear here."
        row={(i) => ({
            name: i.supplier,
            sub: `${i.bill_number || "no bill number"}${i.po_number ? ` · ${i.po_number}` : ""}`,
            value: inr(i.total_amount),
            badge: <StatusBadge dark tone={TONE[i.payment_status]} label={LABEL[i.payment_status]}/>,
        })}
        detail={(i) => (<>
          <PanelHead over={<span className="font-semibold">{i.bill_number || "No bill number"}</span>}
            badges={<StatusBadge dark tone={TONE[i.payment_status]} label={LABEL[i.payment_status]}/>}
            title={i.supplier}/>
          <Tiles items={[
            ["Amount", inr(i.total_amount)],
            ["Purchase order", i.po_number || "Not linked"],
            ["Rows", String((i.invoice_items || []).length)],
            [i.payment_status === "paid" ? "Paid on" : "Sent to you", shortDate(i.payment_status === "paid" ? i.paid_at : i.sent_for_approval_at)],
          ]}/>
          <Journey steps={STEPS} at={STEP_AT[i.payment_status] ?? 0} done={i.payment_status === "paid"}/>
          <PanelFoot text={i.payment_status === "awaiting_approval"
              ? "All three checks agree. Next: approve it, or reject it with a reason."
              : i.payment_status === "approved" ? "Next: record the payment once it is made." : "Nothing to do."}>
            <PanelButton onClick={() => setDrawerId(i.id)}>See details</PanelButton>
            {i.payment_status === "awaiting_approval" && <PanelButton onClick={() => onApprove(i)}>Approve</PanelButton>}
          </PanelFoot>
        </>)}
      />

      {cases.length > 0 && (<div className="mt-5">
        <OwnerCases cases={cases} busy={casesBusy} onDecide={onDecideCase} onSettle={onSettleCase}/>
      </div>)}

      <div className="mt-5"><ToleranceSettings/></div>

      <Drawer
        open={Boolean(sel)}
        title={sel ? (sel.bill_number || "Bill") : ""}
        subtitle={sel && <StatusBadge tone={TONE[sel.payment_status]} label={LABEL[sel.payment_status]}/>}
        onClose={() => setDrawerId(null)}
        footer={sel && sel.payment_status === "awaiting_approval" && (<>
          <Button onClick={() => { onReject(sel); setDrawerId(null); }}><Ban className="h-4 w-4"/> Reject</Button>
          <Button variant="primary" onClick={() => { onApprove(sel); setDrawerId(null); }}><Check className="h-4 w-4"/> Approve</Button>
        </>)}
      >
        {sel && (<>
          <Section title="The bill">
            <DetailList items={[
              ["Supplier", sel.supplier],
              ["Amount", inr(sel.total_amount)],
              ["Purchase order", sel.po_number || "Not linked"],
              ["Bill date", shortDate(sel.invoice_date)],
              ["Sent to you", shortDate(sel.sent_for_approval_at)],
            ]}/>
          </Section>

          <Section title="What the manager checked">
            <ul className="grid gap-2">
              {["Purchase order and goods received agree",
                  "Goods received and the bill agree",
                  "Purchase order and the bill agree"].map((t) => (
                  <li key={t} className="flex items-center gap-3 rounded-[20px] bg-emerald-50 px-4 py-3 text-[15px] text-emerald-700">
                    <Check className="h-4 w-4 shrink-0"/> {t}</li>))}
            </ul>
          </Section>

          <Section title="Rows on the bill">
            <ul className="grid gap-2">
              {(sel.invoice_items || []).map((i) => (
                <li key={i.id || i.item_name} className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-ink-50 px-4 py-3">
                  <span className="font-semibold text-ink-900">{i.item_name}</span>
                  <span className="text-sm text-ink-500">{num(i.quantity)} × {inr(i.rate)} = <b className="text-ink-900">{inr(i.amount)}</b></span>
                </li>))}
            </ul>
          </Section>

          {sel.payment_status === "approved" && (
            <Section title="Record the payment">
              <PayForm inv={sel} busy={loading} onPay={onPay} onDone={() => setDrawerId(null)}/>
            </Section>)}

          {sel.payment_status === "paid" && (
            <Section title="Payment">
              <DetailList items={[
                ["Paid on", shortDate(sel.paid_at)],
                ["How", sel.payment_method || "—"],
                ["Reference", sel.payment_reference || "—"],
              ]}/>
            </Section>)}
        </>)}
      </Drawer>
    </>);
}