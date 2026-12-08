import { Check, X, AlertTriangle, Clock } from "lucide-react";
import { qty, money } from "../utils/match";

/**
 * The 3-way tie-out for one bill row, drawn the way an accountant ticks it:
 *   Ordered ──✓── Received ──✓── Billed        and under it: the rate on the bill against the rate on the PO.
 * Green = agrees, amber = not complete yet, red = does not agree.
 */
const MARK = {
    ok: { icon: Check, cls: "bg-emerald-100 text-emerald-600", line: "bg-emerald-200" },
    warn: { icon: AlertTriangle, cls: "bg-amber-100 text-amber-600", line: "bg-amber-200" },
    bad: { icon: X, cls: "bg-rose-100 text-rose-600", line: "bg-rose-200" },
    wait: { icon: Clock, cls: "bg-ink-100 text-ink-500", line: "bg-ink-100" },
};

function Link({ state, title }) {
    const m = MARK[state] || MARK.wait;
    const Icon = m.icon;
    return (<span className="flex min-w-[52px] flex-1 items-center" title={title}>
      <i className={`h-0.5 flex-1 ${m.line}`}/>
      <b className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${m.cls}`}><Icon className="h-3.5 w-3.5"/></b>
      <i className={`h-0.5 flex-1 ${m.line}`}/>
    </span>);
}

function Node({ label, value, extra }) {
    return (<span className="shrink-0 text-center">
      <small className="block text-[13px] text-ink-500">{label}</small>
      <strong className="block text-lg font-bold tabular-nums text-ink-900">{value}</strong>
      {extra && <em className="block text-[13px] not-italic text-rose-600">{extra}</em>}
    </span>);
}

export function TieOut({ ordered, received, billed, damaged = 0, billRate, poRate, status }) {
    if (ordered === null || ordered === undefined)
        return <p className="text-[15px] text-ink-500">Not on the purchase order, so there is nothing to tie it to.</p>;

    const goods = received <= 0 ? "wait" : received + 0.0005 >= ordered ? "ok" : "warn";
    const goodsBill = ["qty_mismatch", "not_received", "not_on_po"].includes(status) ? "bad" : received <= 0 ? "bad" : "ok";
    const rateOk = ["rate_mismatch", "not_on_po"].includes(status)
        ? false
        : !(billRate !== null && billRate !== undefined && poRate !== null && Math.abs(billRate - poRate) > 0.01);

    return (<div>
      <div className="flex items-center justify-between gap-1">
        <Node label="Ordered" value={qty(ordered)}/>
        <Link state={goods} title="Purchase order against goods received"/>
        <Node label="Received" value={qty(received)} extra={damaged > 0 ? `${qty(damaged)} damaged` : null}/>
        <Link state={goodsBill} title="Goods received against the bill"/>
        <Node label="Billed" value={billed ?? "—"}/>
      </div>
      <p className={`mt-3 flex items-center gap-2 rounded-2xl px-3 py-2 text-sm ${rateOk ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
        {rateOk ? <Check className="h-4 w-4 shrink-0"/> : <X className="h-4 w-4 shrink-0"/>}
        Rate {billRate !== null && billRate !== undefined ? money(Number(billRate)) : "—"} on the bill,{" "}
        {poRate !== null && poRate !== undefined ? money(Number(poRate)) : "—"} on the PO
      </p>
    </div>);
}