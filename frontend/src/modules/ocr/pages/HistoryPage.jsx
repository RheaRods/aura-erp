import { useState } from "react";
import {
    Ban, Undo2, FileText, Check, AlertTriangle, Save, Trash2, ArrowLeft, Search, Download, RefreshCw,
} from "lucide-react";
import { Button, Card, Field, inputClass, LoadState, StatusBadge } from "@/modules/procurement/components/ui";
import { PageHead } from "@/modules/procurement/components/board";
import { inr, shortDate } from "@/modules/procurement/utils/format";
import { paymentLabel } from "../utils/labels";
import { MatchBadge } from "../components/MatchBadge";

/**
 * Saved bills, with their rows open for editing. This is where a manager fixes something the reader got
 * wrong and runs the match again. Opened from "Edit rows" on a bill.
 */
const TONE = {
    processing: "amber", pending: "blue", awaiting_approval: "violet",
    approved: "blue", paid: "green", rejected: "red",
};
const FILTERS = [["all", "All"], ["clear", "Clear"], ["flagged", "Flagged"]];

const DETAIL_LABELS = [
    ["supplier_name_on_bill", "Supplier (on bill)"], ["supplier_gstin", "Supplier GSTIN"], ["supplier_pan", "Supplier PAN"],
    ["supplier_phone", "Phone"], ["supplier_email", "Email"], ["supplier_address", "Supplier address"],
    ["bill_to_name", "Bill to"], ["bill_to_gstin", "Bill to GSTIN"], ["bill_to_address", "Bill to address"],
    ["ship_to_name", "Ship to"], ["ship_to_address", "Ship to address"], ["place_of_supply", "Place of supply"],
    ["payment_terms", "Payment terms"], ["payment_mode", "Payment mode"],
    ["subtotal", "Taxable value", true], ["cgst_total", "CGST", true], ["sgst_total", "SGST", true], ["igst_total", "IGST", true],
    ["tax_total", "Total GST", true], ["round_off", "Round off", true], ["grand_total", "Bill total", true],
    ["bank_name", "Supplier bank"], ["bank_account_name", "Account name"], ["bank_account_no", "Account number"], ["bank_ifsc", "IFSC"],
    ["reader_name", "Read by"],
];

/** What the bill said besides the rows. Empty ones are not shown. */
function BillDetails({ details }) {
    const rows = DETAIL_LABELS.filter(([key]) => details && details[key] !== undefined && details[key] !== null && details[key] !== "");
    if (rows.length === 0)
        return null;
    return (<dl className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map(([key, label, money]) => (
        <div key={key} className="rounded-[20px] bg-white px-4 py-3">
          <dt className="text-[13px] text-ink-500">{label}</dt>
          <dd className="font-semibold text-ink-900">{money ? inr(details[key]) : String(details[key])}</dd>
        </div>))}
    </dl>);
}

export default function HistoryPage({
    history, loading, expandedInvoice, onToggleExpand, onDelete, onUpdateItem, onToggleReview,
    onSaveInvoice, onRecheck, onReject, onReopen, historySaveMessage, onBack, onExport,
}) {
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState("all");
    const q = query.trim().toLowerCase();

    const rows = history.filter((inv) => {
        const hit = !q || (inv.supplier || "").toLowerCase().includes(q) || (inv.bill_number || "").toLowerCase().includes(q);
        const flagged = (inv.invoice_items || []).some((i) => i.needs_review);
        return hit && (filter === "all" || (filter === "flagged" ? flagged : !flagged));
    });
    const failed = historySaveMessage && historySaveMessage.startsWith("Could not");

    return (<>
      <PageHead
        title="Saved bills"
        subtitle="Fix a row the reader got wrong, then save. Saving runs the match again."
        actions={<Button className="px-5 py-3" onClick={onBack}><ArrowLeft className="h-4 w-4"/> Back to invoices</Button>}
      />

      {historySaveMessage && (
        <p className={`mb-5 flex items-start gap-2 rounded-[20px] p-4 text-[15px] ${failed ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
          {failed ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> : <Check className="mt-0.5 h-4 w-4 shrink-0"/>}
          {historySaveMessage}
        </p>)}

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[26px] bg-white p-4">
        <span className="flex min-w-[14rem] flex-1 items-center gap-2 rounded-2xl bg-ink-50 px-4">
          <Search className="h-4 w-4 shrink-0 text-ink-500"/>
          <input className="w-full bg-transparent py-3 text-[15px] text-ink-900 outline-none placeholder:text-ink-500"
            placeholder="Search by supplier or bill number" value={query} onChange={(e) => setQuery(e.target.value)}/>
        </span>
        <span className="inline-flex gap-1 rounded-full bg-ink-50 p-1">
          {FILTERS.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setFilter(v)}
              className={`rounded-full px-4 py-2 text-[15px] font-semibold transition-colors ${filter === v ? "bg-gradient-to-r from-iris-600 to-iris-500 text-white" : "text-ink-600 hover:bg-white"}`}>
              {label}</button>))}
        </span>
        <Button onClick={onExport} disabled={history.length === 0}><Download className="h-4 w-4"/> Export CSV</Button>
      </div>

      <LoadState
        loading={loading}
        empty={!loading && rows.length === 0}
        emptyTitle={history.length === 0 ? "No saved bills yet" : "Nothing matches your search"}
        emptyText={history.length === 0 ? "Scan and save a bill to see it here." : "Try another word, or clear the filter."}
      >
        <div className="grid gap-3">
          {rows.map((inv) => {
            const open = expandedInvoice === inv.id;
            const flagged = (inv.invoice_items || []).some((i) => i.needs_review);
            return (<Card key={inv.id}>
              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button type="button" className="min-w-0 text-left"
                    onClick={() => onToggleExpand(open ? null : inv.id)}>
                    <p className="text-xl font-bold tracking-tight text-ink-900">{inv.supplier}</p>
                    <p className="text-sm text-ink-500">
                      {inv.bill_number ? `Bill ${inv.bill_number} · ` : ""}{shortDate(inv.created_at)} · {inr(inv.total_amount)}
                    </p>
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    {flagged && <StatusBadge tone="amber" label="check rows"/>}
                    {inv.po_number && <StatusBadge tone="slate" label={inv.po_number}/>}
                    {inv.match_status && inv.match_status !== "not_matched" && <MatchBadge kind="invoice" status={inv.match_status}/>}
                    {inv.payment_status && <StatusBadge tone={TONE[inv.payment_status] || "slate"} label={paymentLabel(inv.payment_status)}/>}
                    <StatusBadge tone="slate" label={`${inv.invoice_items?.length || 0} rows`}/>
                    <button type="button" title="Delete this bill" onClick={() => onDelete(inv.id)}
                      className="grid h-9 w-9 place-items-center rounded-full bg-ink-50 text-ink-500 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-4 w-4"/></button>
                  </div>
                </div>

                {open && (<div className="mt-4 rounded-[20px] bg-ink-50 p-4">
                  <BillDetails details={inv.details}/>

                  {inv.invoice_items && inv.invoice_items.length > 0 ? (<>
                    <p className="mb-3 flex items-start gap-2 text-[15px] text-ink-600">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                      Fix the rows if needed, then save. Saving also checks the match again. The flag button
                      clears or re-applies a review flag.
                    </p>

                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[42rem] border-collapse">
                        <thead>
                          <tr className="border-b border-ink-200 text-left text-[13px] text-ink-500">
                            <th className="pb-2 pr-3 font-medium">Item</th>
                            <th className="pb-2 pr-3 font-medium">HSN</th>
                            <th className="pb-2 pr-3 font-medium">Qty</th>
                            <th className="pb-2 pr-3 font-medium">Rate</th>
                            <th className="pb-2 pr-3 font-medium">Amount</th>
                            {inv.purchase_order_id && <th className="pb-2 pr-3 font-medium">Match</th>}
                            <th className="pb-2"/>
                          </tr>
                        </thead>
                        <tbody>
                          {inv.invoice_items.map((item) => (
                            <tr key={item.id} className={`border-b border-ink-200 align-top ${item.needs_review ? "bg-amber-50/60" : ""}`}>
                              <td className="py-2 pr-3"><input className={inputClass} value={item.item_name || ""}
                                onChange={(e) => onUpdateItem(inv.id, item.id, "item_name", e.target.value)}/></td>
                              <td className="w-24 py-2 pr-3"><input className={inputClass} value={item.hsn_code ?? ""}
                                onChange={(e) => onUpdateItem(inv.id, item.id, "hsn_code", e.target.value)}/></td>
                              <td className="w-24 py-2 pr-3"><input className={inputClass} value={item.quantity ?? ""}
                                onChange={(e) => onUpdateItem(inv.id, item.id, "quantity", e.target.value)}/></td>
                              <td className="w-28 py-2 pr-3"><input className={inputClass} value={item.rate ?? ""}
                                onChange={(e) => onUpdateItem(inv.id, item.id, "rate", e.target.value)}/></td>
                              <td className="w-28 py-2 pr-3"><input className={inputClass} value={item.amount ?? ""}
                                onChange={(e) => onUpdateItem(inv.id, item.id, "amount", e.target.value)}/></td>
                              {inv.purchase_order_id && (<td className="w-48 py-3 pr-3">
                                <MatchBadge status={item.match_status} note={item.match_note}/>
                                {item.match_note && <p className="mt-1 text-sm text-ink-500">{item.match_note}</p>}
                              </td>)}
                              <td className="w-14 py-2">
                                <button type="button" onClick={() => onToggleReview(inv.id, item.id)}
                                  title={item.needs_review ? "Clear the flag" : "Flag this row"}
                                  className={`grid h-9 w-9 place-items-center rounded-full ${item.needs_review ? "bg-amber-100 text-amber-600" : "bg-white text-ink-500 hover:bg-ink-100"}`}>
                                  {item.needs_review ? <AlertTriangle className="h-4 w-4"/> : <Check className="h-4 w-4"/>}
                                </button>
                              </td>
                            </tr>))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="primary" onClick={() => onSaveInvoice(inv)}><Save className="h-4 w-4"/> Save changes</Button>
                      {inv.payment_status === "rejected"
                        ? <Button onClick={() => onReopen(inv)} title="Take the rejection back"><Undo2 className="h-4 w-4"/> Reopen</Button>
                        : inv.payment_status !== "paid" &&
                          <Button onClick={() => onReject(inv)} title="Reject this bill and write the reason"><Ban className="h-4 w-4"/> Reject</Button>}
                      {inv.purchase_order_id && inv.payment_status !== "rejected" && (
                        <Button onClick={() => onRecheck(inv)} title="Goods received later, or rows corrected? Run the match again.">
                          <RefreshCw className="h-4 w-4"/> Re-check the match</Button>)}
                    </div>

                    {inv.match_note && <p className="mt-3 text-sm text-ink-600">{inv.match_note}</p>}
                  </>) : (
                    <p className="flex items-center gap-2 text-[15px] text-ink-500">
                      <FileText className="h-4 w-4"/> No rows were saved for this bill.</p>)}
                </div>)}
              </div>
            </Card>);
          })}
        </div>
      </LoadState>
    </>);
}