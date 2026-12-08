import { useState, useEffect, useMemo } from "react";
import { Plus, Wallet, Clock, PackageX, BadgeCheck, RefreshCw, Ban, Undo2, Pencil, Send, Truck } from "lucide-react";
import { Button, Card, Drawer, Section, DetailList, StatusBadge } from "@/modules/procurement/components/ui";
import {
    PageHead, StatRow, StatCard, Bars, Area, Split, Board, FilterPills,
    PanelHead, Tiles, Journey, PanelFoot, PanelButton,
} from "@/modules/procurement/components/board";
import { inr, inrWhole, shortDate } from "@/modules/procurement/utils/format";
import { paymentLabel } from "../utils/labels";
import ExceptionPanel from "../components/ExceptionPanel";
import { fetchPoLines, fetchDeliverySummary } from "../api/ocrApi";
import { TieOut } from "../components/TieOut";

/**
 * Invoices: every supplier bill, where it stands for payment, and why it is held.
 * The board shows the bills; the chosen one opens in the purple panel, and "See details" slides the whole
 * bill in from the right.
 */
const FILTERS = [
    { value: "", label: "All", test: () => true },
    { value: "processing", label: "On hold", test: (s) => s === "processing" },
    { value: "approve", label: "To approve", test: (s) => s === "pending" || s === "awaiting_approval" },
    { value: "pay", label: "To pay", test: (s) => s === "approved" },
    { value: "paid", label: "Paid", test: (s) => s === "paid" },
    { value: "rejected", label: "Rejected", test: (s) => s === "rejected" },
];
const TONE = {
    processing: "amber", pending: "blue", awaiting_approval: "violet",
    approved: "blue", paid: "green", rejected: "red",
};
const STEPS = ["Scanned", "Goods received", "Matched", "Approved", "Paid"];
const NEXT = {
    processing: "Next: sort out the delivery, then re-check the bill.",
    pending: "All three checks agree. Next: send it to the owner.",
    awaiting_approval: "With the owner. Nothing to do here.",
    approved: "Approved. The owner records the payment.",
    paid: "Done. This bill is paid.",
    rejected: "Rejected. It no longer counts as billed.",
};

const waitingForGoods = (inv) => (inv.invoice_items || []).some((i) => i.match_status === "not_received");
const stepAt = (inv) => {
    const st = inv.payment_status;
    if (st === "paid") return 4;
    if (st === "approved") return 3;
    if (st === "awaiting_approval" || st === "pending") return 2;
    if (inv.purchase_order_id && !waitingForGoods(inv)) return 1;
    return 0;
};
const parseDay = (v) => { if (!v) return null; const d = new Date(`${String(v).slice(0, 10)}T00:00:00`); return Number.isNaN(d.getTime()) ? null : d; };

export default function PaymentsPage({
    history, loading, message, selectedId, onSelect, onScan, onRecheck, onReject, onReopen,
    onSendForApproval, onEditRows, onDeliveries, onOpenCase, onGoToCase,
    casesBusy = false, exceptionsKey = 0, openCases = 0,
}) {
    const [filter, setFilter] = useState("");
    const [drawerId, setDrawerId] = useState(null);
    const [lines, setLines] = useState({});
    const [summary, setSummary] = useState(null);

    useEffect(() => {
        let off = false;
        fetchDeliverySummary().then((s) => { if (!off) setSummary(s); }).catch(() => { if (!off) setSummary(false); });
        return () => { off = true; };
    }, [history.length, openCases]);

    const active = FILTERS.find((f) => f.value === filter) || FILTERS[0];
    const rows = history.filter((h) => active.test(h.payment_status));
    const count = (v) => { const f = FILTERS.find((x) => x.value === v) || FILTERS[0]; return history.filter((h) => f.test(h.payment_status)).length; };
    const of = (...s) => history.filter((h) => s.includes(h.payment_status));
    const sum = (list) => list.reduce((t, h) => t + Number(h.total_amount || 0), 0);
    const sel = history.find((h) => h.id === drawerId) || null;

    // the PO lines of the open bill, so the tie-out can show what was ordered and received
    useEffect(() => {
        const poId = sel?.purchase_order_id;
        if (!poId || lines[poId]) return;
        fetchPoLines(poId).then((l) => setLines((p) => ({ ...p, [poId]: l }))).catch(() => { });
    }, [sel, lines]);

    // money paid per week over the last 6 weeks, from the real paid dates
    const paidTrend = useMemo(() => {
        const weeks = [0, 0, 0, 0, 0, 0];
        const today = new Date().setHours(0, 0, 0, 0);
        for (const h of history) {
            const d = parseDay(h.paid_at);
            if (!d) continue;
            const slot = 5 - Math.min(5, Math.max(0, Math.floor((today - d.getTime()) / 604800000)));
            weeks[slot] += Number(h.total_amount || 0) / 1000;
        }
        return weeks;
    }, [history]);

    const damageBars = (summary && summary.damaged ? summary.damaged.trend : [0, 0, 0, 0, 0, 0])
        .map((v, i) => ({ label: i === 5 ? "Now" : `${6 - i}w`, value: v, title: `${v} damaged` }));

    const onHold = of("processing");
    const toApprove = of("pending", "awaiting_approval");
    const toPay = of("approved");
    const paid = of("paid");
    const problems = summary ? summary.damaged.units + summary.not_received.units : null;

    return (<>
      <PageHead
        title="Invoices"
        subtitle="Every supplier bill, checked against the order and the goods received."
        actions={<Button variant="primary" className="px-5 py-3" onClick={onScan}><Plus className="w-4 h-4"/> Scan invoice</Button>}
      />

      <StatRow>
        <StatCard label="On hold" icon={Clock} tone="amber" value={inrWhole(sum(onHold))} unit={onHold.length === 1 ? "bill" : "bills"}
          note={onHold.length ? "Something does not agree yet" : "Nothing is held"}>
          <Split parts={[
            { label: "On hold", value: onHold.length, className: "bg-amber-400" },
            { label: "To approve", value: toApprove.length, className: "bg-iris-500" },
            { label: "To pay", value: toPay.length, className: "bg-sky-400" },
            { label: "Paid", value: paid.length, className: "bg-emerald-400" },
          ]}/>
        </StatCard>

        <StatCard label="Waiting for the owner" icon={Send} value={toApprove.length} unit={toApprove.length === 1 ? "bill" : "bills"}
          note={toApprove.length ? `${inrWhole(sum(toApprove))} to approve` : "Nothing with the owner"}/>

        <StatCard label="Delivery problems" icon={PackageX} tone="red"
          value={summary === null ? "–" : summary === false ? "–" : problems} unit="units"
          note={summary === false ? "Could not load" : openCases ? `${openCases} case(s) open` : "Nothing to follow up"}>
          <Bars items={damageBars}/>
        </StatCard>

        <StatCard label="Paid" icon={BadgeCheck} tone="green" value={inrWhole(sum(paid))} unit={paid.length === 1 ? "bill" : "bills"}
          note="Over the last 6 weeks">
          <Area values={paidTrend} label="Money paid over the last 6 weeks, in thousands"/>
        </StatCard>
      </StatRow>

      {openCases > 0 && (<div className="mb-5">
        <button type="button" onClick={onDeliveries}
          className="flex w-full items-center gap-3 rounded-[26px] bg-white p-5 text-left transition-transform hover:-translate-y-0.5">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-rose-50 text-rose-500"><Truck className="h-5 w-5"/></span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-ink-900">{openCases} delivery {openCases === 1 ? "case" : "cases"} being followed up</span>
            <span className="block text-sm text-ink-500">Goods that arrived damaged, or that did not arrive. Bills stay on hold until these are sorted.</span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-iris-600">Open deliveries</span>
        </button>
      </div>)}

      {message && <div className="mb-5 rounded-[20px] bg-white px-5 py-4 text-[15px] text-ink-700">{message}</div>}

      <Board
        title="All bills"
        filters={<FilterPills label="Filter by status" value={filter} onChange={setFilter}
          options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: count(f.value) }))}/>}
        list={{ loading, error: null, offline: false }}
        rows={rows}
        rowKey={(h) => h.id}
        onOpen={(h) => onSelect(h.id)}
        emptyTitle={filter ? `No ${active.label.toLowerCase()} bills` : "No bills yet"}
        emptyText="Scan a supplier bill to see it here."
        row={(h) => ({
            name: h.supplier,
            sub: `${h.bill_number || "no bill number"} · ${h.po_number || "no PO"}`,
            value: inr(h.total_amount),
            badge: <StatusBadge dark tone={TONE[h.payment_status]} label={paymentLabel(h.payment_status)}/>,
        })}
        detail={(h) => (<>
          <PanelHead
            over={<span className="font-semibold">{h.bill_number || "No bill number"}</span>}
            badges={<StatusBadge dark tone={TONE[h.payment_status]} label={paymentLabel(h.payment_status)}/>}
            title={h.supplier}
          />
          <Tiles items={[
            ["Amount", inr(h.total_amount)],
            ["Purchase order", h.po_number || "Not linked"],
            ["Bill date", shortDate(h.invoice_date)],
            ["Rows", String((h.invoice_items || []).length)],
          ]}/>
          {h.payment_status !== "rejected" && <Journey steps={STEPS} at={stepAt(h)} done={h.payment_status === "paid"}/>}
          <PanelFoot text={NEXT[h.payment_status]}>
            <PanelButton ghost={h.payment_status === "pending"} onClick={() => setDrawerId(h.id)}>See details</PanelButton>
            {h.payment_status === "pending" && <PanelButton onClick={() => onSendForApproval(h)}>Send to owner</PanelButton>}
            {h.payment_status === "processing" && <PanelButton onClick={() => onRecheck(h)}>Re-check</PanelButton>}
          </PanelFoot>
        </>)}
      />

      <Drawer
        open={Boolean(sel)}
        title={sel ? (sel.bill_number || "Bill") : ""}
        subtitle={sel && <StatusBadge tone={TONE[sel.payment_status]} label={paymentLabel(sel.payment_status)}/>}
        onClose={() => setDrawerId(null)}
        footer={sel && (<>
          {["processing", "pending", "rejected"].includes(sel.payment_status) &&
            <Button onClick={() => { setDrawerId(null); onEditRows(sel.id); }}><Pencil className="h-4 w-4"/> Edit rows</Button>}
          {["processing", "pending"].includes(sel.payment_status) && sel.purchase_order_id &&
            <Button onClick={() => onRecheck(sel)}><RefreshCw className="h-4 w-4"/> Re-check</Button>}
          {sel.payment_status === "rejected"
            ? <Button onClick={() => onReopen(sel)}><Undo2 className="h-4 w-4"/> Reopen</Button>
            : !["paid"].includes(sel.payment_status) && <Button onClick={() => onReject(sel)}><Ban className="h-4 w-4"/> Reject</Button>}
          {sel.payment_status === "pending" &&
            <Button variant="primary" onClick={() => onSendForApproval(sel)}><Send className="h-4 w-4"/> Send to owner</Button>}
        </>)}
      >
        {sel && (<>
          <Section title="The bill">
            <DetailList items={[
              ["Supplier", sel.supplier],
              ["Amount", inr(sel.total_amount)],
              ["Purchase order", sel.po_number || "Not linked"],
              ["Bill date", shortDate(sel.invoice_date)],
              ["Payment terms", sel.details?.payment_terms || "—"],
              ["Supplier GSTIN", sel.details?.supplier_gstin || "—"],
            ]}/>
          </Section>

          {sel.payment_status === "paid" && (
            <Section title="Payment">
              <DetailList items={[
                ["Paid on", shortDate(sel.paid_at)],
                ["How", sel.payment_method || "—"],
                ["Reference", sel.payment_reference || "—"],
                ["Approved by", sel.approved_by || "—"],
              ]}/>
            </Section>)}

          {sel.payment_status !== "rejected" && (
            <Section title="Why it is held">
              <ExceptionPanel invoiceId={sel.id} busy={casesBusy} refreshKey={exceptionsKey}
                onOpenCase={(kind, line) => onOpenCase && onOpenCase(kind, line, sel.id)}
                onGoToCase={(id) => { setDrawerId(null); onGoToCase && onGoToCase(id); }}/>
            </Section>)}

          <Section title="Ordered, received and billed">
            {(sel.invoice_items || []).map((it) => {
                const poLines = lines[sel.purchase_order_id] || [];
                const line = poLines.find((l) => l.id === it.po_line_id) || null;
                return (<div key={it.line_id || it.item_name} className="mb-4 rounded-[20px] bg-ink-50 p-4">
                  <p className="mb-2 font-bold text-ink-900">{it.item_name}</p>
                  <TieOut ordered={line ? line.quantity : null} received={line ? line.received : null}
                    billed={it.quantity} damaged={line ? line.damaged : 0}
                    billRate={it.unit_cost} poRate={line ? line.unit_price : null} status={it.match_status}/>
                </div>);
            })}
          </Section>
        </>)}
      </Drawer>
    </>);
}