import { useEffect, useState } from "react";
import { PackageX, Hourglass, AlertTriangle, Loader2, ArrowRight, Check } from "lucide-react";
import { Button, StatusBadge } from "@/modules/procurement/components/ui";
import { num } from "@/modules/procurement/utils/format";
import { fetchInvoiceExceptions } from "../api/ocrApi";

/**
 * WHY this bill is on hold, line by line, instead of one general warning.
 * It separates damaged goods from a short delivery and gives the manager the button that opens the right
 * workflow. Nothing here changes anything; the buttons open a case.
 */
const KIND = {
    damaged: { label: "Damaged goods", icon: PackageX, tone: "red", bar: "bg-rose-400", button: "Examine damaged goods" },
    short: { label: "Short delivery", icon: Hourglass, tone: "amber", bar: "bg-amber-400", button: "Process short delivery" },
    over_billed: { label: "Over-billed", icon: AlertTriangle, tone: "red", bar: "bg-rose-400", button: null },
    not_on_po: { label: "Not on the purchase order", icon: AlertTriangle, tone: "red", bar: "bg-rose-400", button: null },
};
const OK = { label: "Inside the allowed shortage", icon: Check, tone: "green", bar: "bg-emerald-400", button: null };

export default function ExceptionPanel({ invoiceId, busy, onOpenCase, onGoToCase, refreshKey }) {
    const [data, setData] = useState(null);
    const [failed, setFailed] = useState(null);

    useEffect(() => {
        let off = false;
        setData(null);
        setFailed(null);
        fetchInvoiceExceptions(invoiceId)
            .then((d) => { if (!off) setData(d); })
            .catch((e) => { if (!off) setFailed(e instanceof Error ? e.message : "Could not check this bill."); });
        return () => { off = true; };
    }, [invoiceId, refreshKey]);

    if (failed)
        return <p className="rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">Could not work out why this bill is on hold. {failed}</p>;
    if (!data)
        return <p className="flex items-center gap-2 text-[15px] text-ink-500"><Loader2 className="h-4 w-4 animate-spin"/> Checking the order and the goods received...</p>;

    const lines = (data.lines || []).filter((l) => (l.exceptions || []).length || l.within_tolerance);
    if (!lines.length && !(data.problems || []).length)
        return <p className="text-[15px] text-ink-500">Nothing is wrong with the lines on this bill.</p>;

    return (<div>
      {(data.problems || []).map((p, i) => (
        <p key={i} className="mb-3 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">{p}</p>))}

      {lines.map((l, i) => {
        const kind = (l.exceptions || [])[0];
        const k = KIND[kind] || OK;
        const Icon = k.icon;
        const openCase = kind && l.open_cases ? l.open_cases[kind] : null;
        return (<div key={i} className="mb-3 overflow-hidden rounded-[20px] bg-ink-50">
          <div className={`h-1 w-full ${k.bar}`}/>
          <div className="p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Icon className="h-4 w-4 text-ink-700"/>
              <span className="font-bold text-ink-900">{k.label}</span>
              <StatusBadge tone={k.tone} label={l.item_name}/>
            </div>

            <dl className="mb-3 grid gap-1">
              {[["Ordered", num(l.quantity_ordered), false],
                  ["Received", num(l.quantity_received), false],
                  ["Accepted", num(l.quantity_accepted), false],
                  ...(l.quantity_damaged > 0 ? [["Rejected at inspection", num(l.quantity_damaged), true]] : []),
                  ...(l.quantity_outstanding > 0 ? [["Outstanding", num(l.quantity_outstanding), !l.within_tolerance]] : []),
                  ["Invoiced", num(l.quantity_invoiced), false],
              ].map(([a, b, red]) => (
                <div key={a} className="flex justify-between gap-4 text-[15px]">
                  <dt className="text-ink-500">{a}</dt>
                  <dd className={`font-semibold tabular-nums ${red ? "text-rose-600" : "text-ink-900"}`}>{b}</dd>
                </div>))}
            </dl>

            {l.note && <p className="mb-3 text-[15px] leading-relaxed text-ink-700">{l.note}</p>}

            {k.button && (openCase
                ? <Button onClick={() => onGoToCase(openCase.case_id)}>
                    <ArrowRight className="h-4 w-4"/> Open case {openCase.case_number}</Button>
                : <Button variant="primary" disabled={busy} onClick={() => onOpenCase(kind, l)}>
                    <Icon className="h-4 w-4"/> {k.button}</Button>)}
          </div>
        </div>);
      })}
      <p className="text-sm text-ink-500">A bill is never approved or paid while any of this is unresolved.</p>
    </div>);
}