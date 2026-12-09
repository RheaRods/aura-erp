import { Check, AlertTriangle, RotateCcw, X, ArrowRight, ScanLine, ListChecks, Flag } from "lucide-react";
import { Button, Card, Field, inputClass, StatusBadge } from "@/modules/procurement/components/ui";
import { PageHead, StatRow, StatCard, Split } from "@/modules/procurement/components/board";
import { inr } from "@/modules/procurement/utils/format";

// Debug panels (raw OCR text / raw AI answer) are hidden for normal users.
// Developers can turn them on by adding  VITE_SHOW_DEBUG=true  to .env
const SHOW_DEBUG = import.meta.env.VITE_SHOW_DEBUG === "true";

/**
 * STEP 2: only what was read from the supplier's bill. Nothing from the purchase order or the goods receipt
 * is shown here. The manager checks and corrects it, then goes on to the match.
 */
const MORE = [
    [["supplier_pan", "Supplier PAN"], ["supplier_email", "Supplier email"], ["payment_terms", "Payment terms"], ["place_of_supply", "Place of supply"]],
    [["bill_to_name", "Bill to (name)"], ["bill_to_gstin", "Bill to GSTIN"], ["bill_to_address", "Bill to address"]],
    [["ship_to_name", "Ship to (name)"], ["ship_to_address", "Ship to address"]],
    [["cgst_total", "CGST", true], ["sgst_total", "SGST", true], ["igst_total", "IGST", true], ["round_off", "Round off", true]],
    [["bank_name", "Supplier bank"], ["bank_account_name", "Account name"], ["bank_account_no", "Account number"], ["bank_ifsc", "IFSC"]],
];

export default function ReviewPage({
    lineItems, supplier, onSupplier, billNumber, onBillNumber, header, onHeader, totalAmount,
    scanResult, previewUrl, onUpdateItem, onToggleReview, onRemoveItem, onAddItem, onNext, onRescan,
    supplierId, pos, poId, poAuto, poSuggestion, onPoId, billVsPo,
}) {
    const needsReview = lineItems.filter((i) => i.needs_review).length;
    const avg = lineItems.length
        ? Math.round((lineItems.reduce((s, i) => s + (i.confidence || 0), 0) / lineItems.length) * 100)
        : 0;
    const expected = header.grand_total === null ? null : header.grand_total - (header.tax_total || 0) + (header.discount_total || 0);
    const totalsOk = expected !== null && Math.abs(totalAmount - expected) <= 1;

    const text = (key, label, placeholder) => (
      <Field key={key} label={label}>
        <input className={inputClass} value={header[key] ?? ""} placeholder={placeholder || label}
          onChange={(e) => onHeader({ [key]: e.target.value || null })}/>
      </Field>);
    const money = (key, label) => (
      <Field key={key} label={label}>
        <input className={inputClass} value={header[key] ?? ""} placeholder="0.00"
          onChange={(e) => onHeader({ [key]: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })}/>
      </Field>);

    /** The one line about how this bill compares with the purchase order, if one is known yet. */
    const poNote = () => {
        if (poId && billVsPo) {
            const bad = billVsPo.filter((c) => c.state !== "ok").length;
            const poNo = (pos.find((p) => p.id === poId) || {}).po_number || "the order";
            return (<p className={`mb-5 flex items-start gap-2 rounded-[20px] p-4 text-[15px] ${bad ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
              {bad ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> : <Check className="mt-0.5 h-4 w-4 shrink-0"/>}
              <span><strong>Compared with {poNo}{poAuto ? " (found from the number on the bill)" : ""}.</strong>{" "}
                {bad ? `${bad} item(s) do not agree with the order. They are marked below.`
                    : "Every item agrees with the order. Goods received are checked in the next step."}</span>
            </p>);
        }
        if (poSuggestion) {
            return (<div className="mb-5 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
              <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
                <span><strong>The order number on the bill ({header.po_number || "unclear"}) is not exact.</strong>{" "}
                  Did you mean {poSuggestion.po_number}?</span></p>
              <div className="mt-3"><Button onClick={() => onPoId(poSuggestion.id)}>Yes, use {poSuggestion.po_number}</Button></div>
            </div>);
        }
        if (supplierId !== null && pos.length > 0) {
            return (<p className="mb-5 rounded-[20px] bg-ink-50 p-4 text-[15px] text-ink-600">
              {header.po_number ? `No order numbered ${header.po_number} was found for this supplier.`
                  : "No order number could be read from the bill."} You can choose the order in the next step.
            </p>);
        }
        return null;
    };

    return (<>
      <PageHead
        title="Check what was read"
        subtitle="This is what AURA read from the bill. Fix anything wrong, then go on to the match."
        actions={<Button className="px-5 py-3" onClick={onRescan}><RotateCcw className="h-4 w-4"/> Scan again</Button>}
      />

      <StatRow>
        <StatCard label="How sure AURA is" icon={ScanLine} tone={avg >= 80 ? "green" : "amber"} value={`${avg}%`}
          note={avg >= 80 ? "Good read" : "Please check every row"}/>
        <StatCard label="Rows read" icon={ListChecks} value={lineItems.length} unit={lineItems.length === 1 ? "row" : "rows"}
          note={header.item_count !== null && header.item_count !== lineItems.length ? `The bill says ${header.item_count}` : "Matches the bill"}/>
        <StatCard label="Need a look" icon={Flag} tone="amber" value={needsReview} unit="rows"
          note={needsReview ? "Marked in amber below" : "Nothing flagged"}>
          <Split parts={[
            { label: "Fine", value: lineItems.length - needsReview, className: "bg-emerald-400" },
            { label: "Check", value: needsReview, className: "bg-amber-400" },
          ]}/>
        </StatCard>
        <StatCard label="Rows add up to" icon={Check} tone={totalsOk ? "green" : "red"} value={inr(totalAmount)}
          note={expected === null ? "No printed total to compare" : totalsOk ? "Same as the bill total" : `The bill says ${inr(expected)}`}/>
      </StatRow>

      {expected !== null && !totalsOk && (
        <p className="mb-5 flex items-start gap-2 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
          <span>Rows add up to {inr(totalAmount)} but the bill says {inr(expected)}. A row may be wrong or missing.
            {scanResult?.validation?.corrected_total ? ` (${scanResult.validation.message})` : ""}</span>
        </p>)}

      {scanResult?.reader_fallback && (
        <p className="mb-5 flex items-start gap-2 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
          <strong>Please double-check the names and numbers below.</strong> This bill was read in basic mode.
        </p>)}

      {lineItems.length === 0 && (
        <p className="mb-5 flex items-start gap-2 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
          Nothing was read from this bill. Try a clearer, straighter photo, or add the rows by hand.
        </p>)}

      {poNote()}

      <div className="mb-5 grid gap-4 xl:grid-cols-[22rem_1fr]">
        {previewUrl && (<Card title="The photo">
          <div className="p-5 pt-2"><img src={previewUrl} alt="The bill" className="w-full rounded-2xl"/></div>
        </Card>)}

        <Card title="What is on the bill" subtitle="Correct anything AURA got wrong.">
          <div className="p-5 pt-2">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Field label="Supplier (as on the bill)">
                <input className={inputClass} value={supplier} onChange={(e) => onSupplier(e.target.value)} placeholder="Supplier name"/>
              </Field>
              <Field label="Bill number">
                <input className={inputClass} value={billNumber} onChange={(e) => onBillNumber(e.target.value)} placeholder="Bill number"/>
              </Field>
              <Field label="Bill date">
                <input className={inputClass} type="date" value={header.invoice_date ?? ""}
                  onChange={(e) => onHeader({ invoice_date: e.target.value || null })}/>
              </Field>
              <Field label="Due date">
                <input className={inputClass} type="date" value={header.due_date ?? ""}
                  onChange={(e) => onHeader({ due_date: e.target.value || null })}/>
              </Field>
              {text("po_number", "Order number (printed)", "Purchase order number")}
              {text("supplier_gstin", "Supplier GSTIN", "GSTIN")}
              {text("supplier_phone", "Phone")}
              {text("payment_mode", "Payment", "Cash / UPI / Credit")}
              {text("supplier_address", "Address", "Supplier address")}
              {money("discount_total", "Discount")}
              {money("tax_total", "Tax (GST)")}
              {money("grand_total", "Bill total (printed)")}
            </div>

            <details className="mt-4 rounded-[20px] bg-ink-50 p-4" open>
              <summary className="cursor-pointer font-bold text-ink-900">
                More details read from the bill <span className="font-medium text-ink-500">(saved with the bill)</span>
              </summary>
              {MORE.map((group, g) => (
                <div key={g} className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {group.map(([key, label, isMoney]) => (isMoney ? money(key, label) : text(key, label)))}
                </div>))}
            </details>
          </div>
        </Card>
      </div>

      <Card title="Rows on the bill" subtitle="Amber rows were a low-confidence read.">
        <div className="p-5 pt-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] border-collapse">
              <thead>
                <tr className="border-b border-ink-100 text-left text-[13px] text-ink-500">
                  <th className="pb-2 pr-3 font-medium">Item</th>
                  <th className="pb-2 pr-3 font-medium">HSN</th>
                  <th className="pb-2 pr-3 font-medium">Qty</th>
                  <th className="pb-2 pr-3 font-medium">Rate</th>
                  <th className="pb-2 pr-3 font-medium">Amount</th>
                  <th className="pb-2 pr-3 font-medium">Sure</th>
                  <th className="pb-2"/>
                </tr>
              </thead>
              <tbody>
                {lineItems.map((item, i) => (
                  <tr key={i} className={`border-b border-ink-100 align-top ${item.needs_review ? "bg-amber-50/60" : ""}`}>
                    <td className="py-2 pr-3">
                      <input className={inputClass} value={item.item_name || ""} placeholder="Item name"
                        onChange={(e) => onUpdateItem(i, "item_name", e.target.value)}/>
                      {billVsPo && billVsPo[i] && billVsPo[i].state !== "ok" &&
                        <p className="mt-1 text-sm text-amber-600">{billVsPo[i].text}</p>}
                      {item.fix_note &&
                        <p className="mt-1 text-sm text-ink-500">{item.auto_fixed ? "auto-corrected: " : ""}{item.fix_note.replace("Auto-corrected: ", "")}</p>}
                    </td>
                    <td className="w-24 py-2 pr-3"><input className={inputClass} placeholder="HSN" value={item.hsn_code ?? ""}
                      onChange={(e) => onUpdateItem(i, "hsn_code", e.target.value)}/></td>
                    <td className="w-24 py-2 pr-3"><input className={inputClass} placeholder="0" value={item.quantity ?? ""}
                      onChange={(e) => onUpdateItem(i, "quantity", e.target.value)}/></td>
                    <td className="w-28 py-2 pr-3"><input className={inputClass} placeholder="0.00" value={item.rate ?? ""}
                      onChange={(e) => onUpdateItem(i, "rate", e.target.value)}/></td>
                    <td className="w-28 py-2 pr-3"><input className={inputClass} placeholder="0.00" value={item.amount ?? ""}
                      onChange={(e) => onUpdateItem(i, "amount", e.target.value)}/></td>
                    <td className="w-24 py-3 pr-3">
                      <StatusBadge tone={item.needs_review ? "amber" : "green"} label={`${Math.round((item.confidence || 0) * 100)}%`}/>
                    </td>
                    <td className="w-24 py-2">
                      <span className="flex gap-1">
                        <button type="button" onClick={() => onToggleReview(i)}
                          title={item.needs_review ? "Clear the flag" : "Flag this row"}
                          className={`grid h-9 w-9 place-items-center rounded-full ${item.needs_review ? "bg-amber-100 text-amber-600" : "bg-ink-50 text-ink-500 hover:bg-ink-100"}`}>
                          {item.needs_review ? <AlertTriangle className="h-4 w-4"/> : <Check className="h-4 w-4"/>}
                        </button>
                        <button type="button" onClick={() => onRemoveItem(i)} title="Remove this row"
                          className="grid h-9 w-9 place-items-center rounded-full bg-ink-50 text-ink-500 hover:bg-rose-50 hover:text-rose-600">
                          <X className="h-4 w-4"/>
                        </button>
                      </span>
                    </td>
                  </tr>))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Button onClick={onAddItem}>+ Add a row</Button>
            <p className="text-[15px] text-ink-500">Total
              <strong className="ml-3 text-[1.75rem] font-bold tabular-nums tracking-tight text-ink-900">{inr(totalAmount)}</strong></p>
          </div>
        </div>
      </Card>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" className="px-5 py-3" disabled={lineItems.length === 0} onClick={onNext}>
          Next: match with the order <ArrowRight className="h-4 w-4"/>
        </Button>
        <Button className="px-5 py-3" onClick={onRescan}><RotateCcw className="h-4 w-4"/> Scan again</Button>
      </div>

      {SHOW_DEBUG && scanResult.debug_raw_ocr_text && (
        <details className="mt-5 rounded-[20px] bg-white p-5">
          <summary className="cursor-pointer font-bold text-ink-900">Raw OCR text (for debugging)</summary>
          <pre className="mt-3 overflow-x-auto text-sm text-ink-600">{scanResult.debug_raw_ocr_text}</pre>
        </details>)}
      {SHOW_DEBUG && scanResult.debug_groq_raw && (
        <details className="mt-3 rounded-[20px] bg-white p-5">
          <summary className="cursor-pointer font-bold text-ink-900">Raw reader response (for debugging)</summary>
          <pre className="mt-3 overflow-x-auto text-sm text-ink-600">{scanResult.debug_groq_raw}</pre>
        </details>)}
    </>);
}