import { Check, AlertTriangle, PackageCheck, Undo2, Wallet } from "lucide-react";
import { Card, StatusBadge } from "@/modules/procurement/components/ui";
import { money, qty, stillToCome, damagedBalance, totalExcess, poVsGoods, billChecks } from "../utils/match";
import { invoiceLabel } from "../utils/labels";

/**
 * The last box before saving: one plain summary of the whole bill.
 * Result, the reasons, money billed too much, items not on the PO, what is still to come, the damaged-goods
 * balance, and what happens next.
 */
export function BillSummary({ poChosen, overall, rows, items, poLines, totalAmount }) {
    if (!poChosen) {
        return (<Card title="Summary">
          <p className="px-5 pb-5 text-[15px] text-ink-600">
            No purchase order is chosen, so nothing was matched. If you save now, the bill is kept{" "}
            <strong className="text-ink-900">On hold</strong> in Invoices until it is matched with a PO.
          </p>
        </Card>);
    }

    const ok = overall === "matched";
    const problems = rows.map((r, i) => ({ r, item: items[i] })).filter((x) => x.r.status !== "matched");
    const notOnPo = problems.filter((x) => x.r.status === "not_on_po");
    const excess = totalExcess(rows);
    const left = stillToCome(poLines, items);
    const damaged = damagedBalance(poLines);
    const goods = poVsGoods(poLines);
    const checks = billChecks(items, poLines);
    const three = [
        {
            name: "Order against goods received", ask: "Did we receive what we ordered?",
            bad: goods.filter((g) => g.state !== "ok"),
            what: goods.filter((g) => g.state !== "ok").map((g) => `${g.line.item_description}: ${g.text}`),
        },
        {
            name: "Goods received against the bill", ask: "Are we billed only for what we received?",
            bad: checks.filter((c) => c.grn.state !== "ok"),
            what: checks.map((c, i) => ({ c, i })).filter((x) => x.c.grn.state !== "ok").map((x) => `${items[x.i].item_name || "Row"}: ${x.c.grn.text}`),
        },
        {
            name: "Order against the bill", ask: "Are the items, rate and quantity as agreed?",
            bad: checks.filter((c) => c.po.state !== "ok"),
            what: checks.map((c, i) => ({ c, i })).filter((x) => x.c.po.state !== "ok").map((x) => `${items[x.i].item_name || "Row"}: ${x.c.po.text}`),
        },
    ];
    const waiting = rows.some((r) => r.status === "not_received");

    const facts = [
        ["Bill total", `${money(totalAmount)} · ${items.length} item(s)`, null],
        ["Result", ok ? "The order, the goods received and the bill agree on every row."
            : overall === "needs_review" ? "Everything agrees, but some rows were flagged while reading the bill. Please check them."
                : `${problems.length} of ${items.length} row(s) need a manager's check before payment.`, null],
        ...(excess > 0 ? [["Billed too much", `${money(excess)} above what was ordered and received`, null]] : []),
        ...(notOnPo.length ? [["Not on the order", `${notOnPo.map((x) => x.item.item_name).join(", ")}. They stay on this bill only and are not added to the item master.`, null]] : []),
        ...(left.length ? [["Still to come",
            `${left.slice(0, 5).map((r) => `${r.line.item_description} (${qty(r.remaining)} of ${qty(r.line.quantity)})`).join(", ")}${left.length > 5 ? ` and ${left.length - 5} more` : ""}`,
            PackageCheck]] : []),
        ...(damaged.rows.length ? [["Damaged goods",
            `${money(damaged.total)} balance with the supplier (${damaged.rows.map((d) => `${d.line.item_description}: ${qty(d.units)} × ${money(d.line.unit_price)}`).join("; ")}). Open a case on the Deliveries screen to sort it out.`,
            Undo2]] : []),
        ["What happens next", ok ? "After saving, this bill appears in Invoices as ready to send to the owner."
            : waiting ? "After saving, this bill stays on hold in Invoices. Once the warehouse records the delivery, open the bill and press Re-check."
                : "After saving, this bill stays on hold in Invoices until a manager checks it.", Wallet],
    ];

    return (<Card title="Summary" subtitle="Everything the three checks found, before you save.">
      <div className="px-5 pb-5">
        <div className="mb-4">
          <StatusBadge tone={ok ? "green" : overall === "needs_review" ? "amber" : "red"}
            label={ok ? "Ready to save" : String(invoiceLabel(overall)).replace(/^[✓✕]\s*/, "")}/>
        </div>

        <ul className="mb-5 grid gap-2">
          {three.map((t) => (<li key={t.name} className="rounded-[20px] bg-ink-50 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${t.bad.length ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-600"}`}>
                {t.bad.length ? <AlertTriangle className="h-3.5 w-3.5"/> : <Check className="h-3.5 w-3.5"/>}
              </span>
              <span className="font-bold text-ink-900">{t.name}</span>
              <span className="text-sm text-ink-500">{t.ask}</span>
            </div>
            {t.what.slice(0, 3).map((w, i) => <p key={i} className="mt-1 pl-9 text-sm text-ink-600">{w}</p>)}
          </li>))}
        </ul>

        <dl className="grid gap-2">
          {facts.map(([a, b, Icon]) => (
            <div key={a} className="flex flex-wrap justify-between gap-3 border-b border-ink-100 pb-2 text-[15px] last:border-0">
              <dt className="text-ink-500">{a}</dt>
              <dd className="flex max-w-[34rem] items-start gap-2 text-right font-semibold text-ink-900">
                {Icon ? <Icon className="mt-1 h-4 w-4 shrink-0 text-ink-400"/> : null}{b}</dd>
            </div>))}
        </dl>
      </div>
    </Card>);
}