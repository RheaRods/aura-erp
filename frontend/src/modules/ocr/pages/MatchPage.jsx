import { Check, AlertTriangle, Loader2, Scan, Save, ArrowLeft, PackageX } from "lucide-react";
import { Button, Card, Field, inputClass } from "@/modules/procurement/components/ui";
import { PageHead } from "@/modules/procurement/components/board";
import { inr } from "@/modules/procurement/utils/format";
import { damagedBalance } from "../utils/match";
import { MatchBadge } from "../components/MatchBadge";
import { DuplicateWarning } from "../components/DuplicateWarning";
import { BillSummary } from "../components/BillSummary";
import { TieOut } from "../components/TieOut";

/**
 * STEP 3: the 3-way match. Each bill row (already checked in step 2) is set next to the order line and what
 * was actually received, and the result is shown. Then the manager saves.
 * Nothing in the order or the goods receipts is changed here.
 */
const Note = ({ tone = "info", children }) => {
    const cls = { ok: "bg-emerald-50 text-emerald-700", warn: "bg-amber-50 text-amber-700", bad: "bg-rose-50 text-rose-700", info: "bg-ink-50 text-ink-600" }[tone];
    const Icon = tone === "ok" ? Check : AlertTriangle;
    return (<p className={`mb-4 flex items-start gap-2 rounded-[20px] p-4 text-[15px] ${cls}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0"/><span>{children}</span></p>);
};

export default function MatchPage({
    lineItems, supplier, billNumber, header, totalAmount, suppliers, supplierId, onSupplierId,
    pos, poId, onPoId, poAuto, poSuggestion, poLines, rowMatches, overallMatch, onSetPoLine,
    dbError, duplicate, allowDuplicate, onAllowDuplicate, saving, saveMessage, onSave, onBack, onRescan, onGoList,
    onGoDeliveries,
}) {
    const saved = saveMessage && saveMessage.type === "ok";
    // Damaged goods owed back by the supplier. Drives the wording of the save button and what is offered
    // afterwards: the bill is only half the story, somebody still has to get the goods or the money back.
    const damaged = poId ? damagedBalance(poLines) : { total: 0, rows: [] };
    const hasDamage = damaged.rows.length > 0;
    const facts = [
        ["Supplier on the bill", supplier || "—"],
        ["Bill number", billNumber || "—"],
        ["Bill date", header.invoice_date || "—"],
        ["Order number printed", header.po_number || "—"],
        ["Rows", String(lineItems.length)],
        ["Bill total", inr(totalAmount)],
    ];

    return (<>
      <PageHead
        title="Match with the order"
        subtitle="AURA compares each row with the order and with what was actually received. Nothing in the order or the receipts is changed."
        actions={!saved && <Button className="px-5 py-3" onClick={onBack}><ArrowLeft className="h-4 w-4"/> Back to the bill</Button>}
      />

      <Card title="This bill">
        <div className="p-5 pt-2">
          <dl className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {facts.map(([a, b]) => (<div key={a} className="rounded-[20px] bg-ink-50 px-4 py-3">
              <dt className="text-[13px] text-ink-500">{a}</dt>
              <dd className="font-bold text-ink-900">{b}</dd></div>))}
          </dl>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Supplier in AURA" required>
              <select className={inputClass} value={supplierId ?? ""}
                onChange={(e) => onSupplierId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{suppliers.length ? "Choose the supplier..." : "No suppliers found"}</option>
                {suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Purchase order">
              <select className={inputClass} value={poId} onChange={(e) => onPoId(e.target.value)} disabled={supplierId === null}>
                <option value="">{supplierId === null ? "Choose the supplier first" : pos.length ? "Choose the order (optional)..." : "No open orders for this supplier"}</option>
                {pos.map((p) => (<option key={p.id} value={p.id}>
                  {p.po_number} · {String(p.status).replace(/_/g, " ")}{p.total_amount ? ` · ${inr(p.total_amount)}` : ""}</option>))}
              </select>
            </Field>
          </div>
        </div>
      </Card>

      <div className="mt-5">
        {poId && poAuto && <Note tone="ok"><strong>Order found automatically</strong> from the number on the bill ({header.po_number}). Its goods receipts are loaded below.</Note>}

        {!poId && supplierId !== null && poSuggestion && (
          <div className="mb-4 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
            <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
              <span><strong>The order number on the bill ({header.po_number || "unclear"}) is not exact.</strong>{" "}
                Did you mean <strong>{poSuggestion.po_number}</strong>?</span></p>
            <div className="mt-3"><Button onClick={() => onPoId(poSuggestion.id)}>Yes, use {poSuggestion.po_number}</Button></div>
          </div>)}

        {!poId && supplierId !== null && !poSuggestion && pos.length > 0 && (
          <Note>{header.po_number ? `No order numbered ${header.po_number} was found for this supplier.` : "No order number could be read from the bill."} Please choose the order above.</Note>)}

        {dbError && <Note tone="bad">{dbError}</Note>}
        {duplicate && <DuplicateWarning duplicate={duplicate} allow={allowDuplicate} onAllow={onAllowDuplicate}/>}

        {poId && poLines.length > 0 && poLines.every((l) => l.delivered <= 0) && (
          <Note><strong>No delivery is recorded for this order yet.</strong> The warehouse records deliveries in
            Deliveries and Receipts. You can save now: the bill stays on hold, and once the goods are received
            you can open the bill and press Re-check.</Note>)}
      </div>

      <Card title={poId ? "Row by row" : "Rows on the bill"}
        subtitle={poId
            ? "Each row is compared three ways: the order against goods received, goods received against the bill, and the order against the bill. Rates are compared before GST."
            : "Choose a purchase order above to run the match. You can also save the bill without one."}>
        <div className="grid gap-3 p-5 pt-2">
          {lineItems.map((item, i) => {
            const m = rowMatches[i];
            const line = poLines.find((l) => l.id === item.po_line_id);
            return (<div key={i} className={`rounded-[20px] p-4 ${item.needs_review ? "bg-amber-50/60" : "bg-ink-50"}`}>
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-ink-900">{item.item_name || "—"}</p>
                  <p className="text-sm text-ink-500">{item.quantity ?? "—"} × {item.rate ?? "—"} = {inr(item.amount || 0)}</p>
                </div>
                {poId && <MatchBadge status={m?.status} note={m?.note}/>}
              </div>

              {poId && (<div className="mb-3">
                <Field label="Which order line is this row?">
                  <select className={inputClass} value={item.po_line_id ?? ""} onChange={(e) => onSetPoLine(i, e.target.value)}>
                    <option value="">Not on the order</option>
                    {poLines.map((l) => <option key={l.id} value={l.id}>Line {l.line_number}: {l.item_description}</option>)}
                  </select>
                </Field>
              </div>)}

              {poId && (<div className="rounded-[20px] bg-white p-4">
                <TieOut ordered={line ? line.quantity : null} received={line ? line.received : 0}
                  damaged={line ? line.damaged : 0} billed={item.quantity} billRate={item.rate}
                  poRate={line ? line.unit_price : null} status={m?.status}/>
              </div>)}

              {poId && (m?.note || m?.progress) && <p className="mt-2 text-sm text-ink-600">{m.note || m.progress}</p>}
            </div>);
          })}
        </div>
      </Card>

      <div className="mt-5">
        <BillSummary poChosen={!!poId} overall={overallMatch} rows={rowMatches} items={lineItems}
          poLines={poLines} totalAmount={totalAmount}/>
      </div>

      {saved && (
        <div className="mt-5 flex flex-wrap items-center gap-4 rounded-[26px] bg-emerald-50 p-5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-emerald-600">
            <Check className="h-5 w-5"/></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-emerald-800">{saveMessage.text}</p>
            <p className="text-sm text-emerald-700">
              {hasDamage
                  ? `The bill is on hold. ${inr(damaged.total)} of damaged goods is still owed back by the supplier.`
                  : "The bill and its rows are now in Invoices."}
            </p>
          </div>
          {hasDamage && onGoDeliveries
              ? (<>
                  <Button onClick={onGoList}>See it in Invoices</Button>
                  <Button variant="primary" onClick={onGoDeliveries}>
                    <PackageX className="h-4 w-4"/> Examine the damaged goods
                  </Button>
                </>)
              : (<>
                  <Button onClick={onGoList}>See it in Invoices</Button>
                  <Button variant="primary" onClick={onRescan}><Scan className="h-4 w-4"/> Scan another</Button>
                </>)}
        </div>)}

      {saveMessage && saveMessage.type === "err" && (
        <p className="mt-5 flex items-start gap-2 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> {saveMessage.text}</p>)}

      {!saved && (<div className="mt-5">
        {hasDamage && (
          <p className="mb-3 flex items-start gap-2 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
            <PackageX className="mt-0.5 h-4 w-4 shrink-0"/>
            <span>Saving puts this bill on hold and takes you straight to the damaged goods, so you can ask
              the supplier to replace or collect them. The bill has to be saved first: the case is raised
              against it.</span>
          </p>)}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className="px-5 py-3"
            disabled={saving || lineItems.length === 0 || supplierId === null || (!!duplicate && !allowDuplicate)}
            onClick={onSave}>
            {saving ? <><Loader2 className="h-4 w-4 animate-spin"/> Saving...</>
                : hasDamage ? <><PackageX className="h-4 w-4"/> Save and examine the damaged goods</>
                : <><Save className="h-4 w-4"/> {poId ? "Save this bill" : "Save without an order"}</>}
          </Button>
          <Button className="px-5 py-3" onClick={onBack}><ArrowLeft className="h-4 w-4"/> Back</Button>
        </div>
      </div>)}
    </>);
}