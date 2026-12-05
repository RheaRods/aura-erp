import { useState, useCallback, useEffect, useMemo } from "react";
import { pendingBillScan, clearBillScan } from "@/lib/billScan";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/modules/procurement/components/ui";
import { extractFromImage, extractLineItems, fetchSuppliers, fetchPurchaseOrders, fetchPoLines, saveInvoiceToDb, findDuplicateInvoice, findDuplicateByBill } from "../api/ocrApi";
import { compareAll, invoiceStatus, suggestPoLine, nameContainment, findPoByNumber, billChecks } from "../utils/match";
import { runOcr, prepareBillImage } from "../utils/ocr";
import { useInvoiceHistory } from "../hooks/useInvoiceHistory";
import ScanPage from "./ScanPage";
import ReviewPage from "./ReviewPage";
import MatchPage from "./MatchPage";
import { Stepper } from "../components/Stepper";
import HistoryPage from "./HistoryPage";
import OwnerPage from "./OwnerPage";
import { useRole } from "../utils/role";
import PaymentsPage from "./PaymentsPage";
import DeliveriesPage from "./DeliveriesPage";
import { useDeliveryCases } from "../hooks/useDeliveryCases";
const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB, same limit shown on the upload box
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const EMPTY_HEADER = {
    invoice_date: null, due_date: null, po_number: null, supplier_gstin: null, supplier_phone: null,
    supplier_address: null, payment_mode: null, subtotal: null, discount_total: null, tax_total: null,
    grand_total: null, item_count: null,
    supplier_pan: null, supplier_email: null, bill_to_name: null, bill_to_address: null, bill_to_gstin: null,
    ship_to_name: null, ship_to_address: null, place_of_supply: null, payment_terms: null, cgst_total: null,
    sgst_total: null, igst_total: null, round_off: null, bank_name: null, bank_account_name: null,
    bank_account_no: null, bank_ifsc: null,
};
/** The whole Invoice OCR module. Drop <OcrPage /> into any page (for example Accounts -> Invoices). */
export function OcrPage() {
    // Opened from Procurement's "Scan the bill": start on Scan, with that supplier and purchase order chosen.
    const [fromDelivery] = useState(pendingBillScan);
    useEffect(() => clearBillScan(), []);
    const [view, setView] = useState(fromDelivery ? "scan" : "list");
    const [selectedInvoice, setSelectedInvoice] = useState(null);
    const [role, setRole] = useRole();
    const [file, setFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [scanning, setScanning] = useState(false);
    const [scanStage, setScanStage] = useState("");
    const [scanError, setScanError] = useState(null);
    const [scanResult, setScanResult] = useState(null);
    const [scanDuplicate, setScanDuplicate] = useState(null);
    const [lineItems, setLineItems] = useState([]);
    const [supplier, setSupplier] = useState("");
    const [billNumber, setBillNumber] = useState("");
    const [suppliers, setSuppliers] = useState([]);
    const [supplierId, setSupplierId] = useState(fromDelivery?.supplierId ?? null);
    const [pos, setPos] = useState([]);
    const [poId, setPoId] = useState(fromDelivery?.poId ?? "");
    const [poAuto, setPoAuto] = useState(false); // true when AURA found the PO from the number printed on the bill
    const [poLines, setPoLines] = useState([]);
    const [dbError, setDbError] = useState(null);
    const [header, setHeader] = useState(EMPTY_HEADER);
    const [saving, setSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState(null);
    const [duplicate, setDuplicate] = useState(null);
    const [allowDuplicate, setAllowDuplicate] = useState(false);
    const [expandedInvoice, setExpandedInvoice] = useState(null);
    const h = useInvoiceHistory(setDbError);
    const dc = useDeliveryCases(setDbError);
    const [selectedCase, setSelectedCase] = useState(null);
    const [exceptionsKey, setExceptionsKey] = useState(0); // bumped so the matching screen re-checks after a case is opened
    useEffect(() => {
        h.load();
        dc.load();
        fetchSuppliers().then(setSuppliers).catch((e) => setDbError(`Could not load suppliers. ${e.message}`));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // pick the supplier automatically when the name read from the bill is close to one in the list
    useEffect(() => {
        if ((view !== "review" && view !== "match") || supplierId !== null || !supplier || suppliers.length === 0)
            return;
        let best = null;
        let bestScore = 0.65;
        for (const s of suppliers) {
            const score = nameContainment(supplier, s.name);
            if (score > bestScore) {
                best = s;
                bestScore = score;
            }
        }
        if (best)
            setSupplierId(best.supplier_id);
    }, [view, supplier, suppliers, supplierId]);
    // supplier chosen -> load that supplier's purchase orders
    useEffect(() => {
        setPoId("");
        setPoAuto(false);
        setPoLines([]);
        setPos([]);
        if (supplierId === null)
            return;
        fetchPurchaseOrders(supplierId).then(setPos).catch((e) => setDbError(`Could not load purchase orders. ${e.message}`));
    }, [supplierId]);
    // The PO number printed on the bill is searched among this supplier's POs. Only an exact match is selected by itself.
    useEffect(() => {
        if (poId || !header.po_number || pos.length === 0)
            return;
        const { exact } = findPoByNumber(pos, header.po_number);
        if (exact) {
            setPoId(exact.id);
            setPoAuto(true);
        }
    }, [pos, header.po_number, poId]);
    // not exact but very close (OCR may have misread a character): only suggest, never link by itself
    const poSuggestion = useMemo(() => (poId ? null : findPoByNumber(pos, header.po_number).suggestion), [pos, header.po_number, poId]);
    const choosePo = (id) => { setPoAuto(false); setPoId(id); };
    // same supplier + same bill number already saved? warn before saving it twice
    useEffect(() => {
        setAllowDuplicate(false);
        setDuplicate(null);
        if (view !== "match" || supplierId === null || !billNumber.trim())
            return;
        let cancelled = false;
        findDuplicateInvoice(supplierId, billNumber, header.invoice_date)
            .then((d) => { if (!cancelled)
            setDuplicate(d); })
            .catch((e) => { if (!cancelled)
            setDbError(`Could not check for a duplicate bill. ${e.message}`); });
        return () => { cancelled = true; };
    }, [view, supplierId, billNumber, header.invoice_date]);
    // PO chosen -> load its lines + what was received + what was already billed, and suggest which bill row is which PO line
    useEffect(() => {
        if (!poId) {
            setPoLines([]);
            setLineItems((prev) => prev.map((it) => ({ ...it, po_line_id: null })));
            return;
        }
        fetchPoLines(poId)
            .then((lines) => {
            setPoLines(lines);
            setLineItems((prev) => {
                const used = new Set();
                return prev.map((it) => {
                    const hit = suggestPoLine(it.item_name, lines, used);
                    if (hit)
                        used.add(hit.id);
                    return { ...it, po_line_id: hit ? hit.id : null };
                });
            });
        })
            .catch((e) => setDbError(`Could not load the PO lines. ${e.message}`));
    }, [poId]);
    // 3-way match result for every row, and for the whole invoice
    // step 2 helper: how each bill row compares with the PO (items, rate, quantity ordered). Goods received come in step 3.
    const billVsPo = useMemo(() => (poId && poLines.length ? billChecks(lineItems, poLines).map((c) => c.po) : null), [lineItems, poLines, poId]);
    const rowMatches = useMemo(() => compareAll(lineItems, poLines, !!poId), [lineItems, poLines, poId]);
    const overallMatch = invoiceStatus(rowMatches, !!poId, lineItems.some((i) => i.needs_review));
    const setPoLine = (index, lineId) => {
        setLineItems((prev) => prev.map((it, i) => (i === index ? { ...it, po_line_id: lineId || null } : it)));
    };
    const onFileChange = (e) => {
        const input = e.target;
        const f = input.files?.[0] ?? null;
        setScanError(null);
        if (previewUrl)
            URL.revokeObjectURL(previewUrl); // free the old preview from memory
        if (f && !ALLOWED_TYPES.includes(f.type)) {
            setFile(null);
            setPreviewUrl(null);
            setScanError("Please upload a PNG, JPG or WEBP image.");
            input.value = "";
            return;
        }
        if (f && f.size > MAX_FILE_BYTES) {
            setFile(null);
            setPreviewUrl(null);
            setScanError("This image is larger than 8 MB. Please upload a smaller photo.");
            input.value = "";
            return;
        }
        setFile(f);
        setPreviewUrl(f ? URL.createObjectURL(f) : null);
    };
    const scanInvoice = useCallback(async () => {
        if (!file)
            return;
        setScanning(true);
        setScanError(null);
        setScanResult(null);
        setScanDuplicate(null);
        try {
            // Normal way: a vision reader looks at the photo itself (much more accurate than text read in the browser).
            // Backup way: if that fails for any reason, Tesseract reads the text here and the text reader takes over.
            let data;
            let fallbackReason = "";
            try {
                setScanStage("Preparing the photo...");
                const prepared = await prepareBillImage(file);
                setScanStage("Reading the bill...");
                // a short running commentary, so the wait never looks frozen
                const t1 = setTimeout(() => setScanStage("Reading the rows and totals..."), 4000);
                const t2 = setTimeout(() => setScanStage("Almost there, checking the numbers..."), 10000);
                try {
                    // 55 s at most, then the backup reader takes over (a stuck scan must never hang the screen)
                    data = await Promise.race([
                        extractFromImage(prepared),
                        new Promise((_, reject) => setTimeout(() => reject(new Error("The reader took too long (over 55 seconds).")), 55000)),
                    ]);
                }
                finally {
                    clearTimeout(t1);
                    clearTimeout(t2);
                }
                if (data.error)
                    throw new Error(data.error);
            }
            catch (visionError) {
                console.warn("Vision reader failed, using the backup reader:", visionError);
                fallbackReason = visionError instanceof Error ? visionError.message : String(visionError);
                setScanStage("Trying the backup reader...");
                const ocrResult = await runOcr(file, () => { });
                if (!ocrResult.text.trim()) {
                    throw new Error("No readable text was found in the image. Try a clearer photo.");
                }
                setScanStage("Extracting line items...");
                data = await extractLineItems(ocrResult.text);
                if (data.error)
                    throw new Error(data.error);
                // remembered so the review screen can say plainly that the basic reader was used, and why
                data = { ...data, reader_fallback: true, reader_fallback_reason: fallbackReason };
            }
            // Already saved? Stop here with an error, before the review screen opens.
            setScanStage("Checking if this bill is already saved...");
            const known = suppliers.length ? suppliers : await fetchSuppliers();
            const dup = await findDuplicateByBill(data.bill_number, data.supplier, known, data.header?.invoice_date);
            if (dup) {
                setScanDuplicate(dup);
                return;
            }
            // Always go to review, even with 0 items, so the debug sections
            // (raw OCR text, raw Groq response) are visible instead of hidden.
            setScanResult(data);
            setLineItems(data.line_items || []);
            setSupplier(data.supplier || "");
            setBillNumber(data.bill_number || "");
            setHeader({ ...EMPTY_HEADER, ...(data.header || {}) });
            setView("review");
        }
        catch (err) {
            const message = err instanceof Error ? err.message : "The invoice image could not be processed.";
            setScanError(message);
        }
        finally {
            setScanning(false);
            setScanStage("");
        }
    }, [file]);
    const updateItem = (index, field, value) => {
        setLineItems((prev) => {
            const next = [...prev];
            const item = { ...next[index] };
            if (field === "item_name" || field === "hsn_code") {
                item[field] = value;
            }
            else {
                const num = value === "" ? null : parseFloat(value);
                item[field] = isNaN(num) ? null : num;
            }
            next[index] = item;
            return next;
        });
    };
    const removeItem = (index) => {
        setLineItems((prev) => prev.filter((_, i) => i !== index));
    };
    const toggleReview = (index) => {
        setLineItems((prev) => {
            const next = [...prev];
            next[index] = { ...next[index], needs_review: !next[index].needs_review };
            return next;
        });
    };
    const addItem = () => {
        setLineItems((prev) => [
            ...prev,
            { item_name: "", hsn_code: null, quantity: null, rate: null, amount: null, confidence: 0, needs_review: true },
        ]);
    };
    const totalAmount = lineItems.reduce((sum, i) => sum + (parseFloat(String(i.amount)) || 0), 0);
    const saveInvoice = async () => {
        if (supplierId === null) {
            setSaveMessage({ type: "err", text: "Please choose the supplier from the list before saving." });
            return;
        }
        setSaving(true);
        setSaveMessage(null);
        try {
            // check once more right before saving, in case the same bill was saved in the meantime
            if (!allowDuplicate) {
                const dup = await findDuplicateInvoice(supplierId, billNumber, header.invoice_date);
                if (dup) {
                    setDuplicate(dup);
                    setSaveMessage({ type: "err", text: "This bill number is already saved for this supplier. Tick the box above if it is a different bill." });
                    return;
                }
            }
            // Laravel runs the 3-way match again on its side and fills every match column
            await saveInvoiceToDb({
                supplierId,
                purchaseOrderId: poId || null,
                billNumber,
                fileName: file?.name || "",
                header,
                supplierName: supplier,
                readerName: scanResult?.reader_fallback ? "Basic reader (Tesseract + Groq text)" : (scanResult?.reader || null),
                items: lineItems,
                allowDuplicate,
            });
            setSaveMessage({ type: "ok", text: "Saved to the database successfully." });
            await h.load();
        }
        catch (err) {
            const message = err instanceof Error ? err.message : "Please try again.";
            setSaveMessage({ type: "err", text: `Could not save the invoice. ${message}` });
            console.error("Save failed", err);
        }
        finally {
            setSaving(false);
        }
    };
    const resetAll = () => {
        if (previewUrl)
            URL.revokeObjectURL(previewUrl);
        setFile(null);
        setPreviewUrl(null);
        setScanResult(null);
        setLineItems([]);
        setSupplier("");
        setBillNumber("");
        setHeader(EMPTY_HEADER);
        setSupplierId(null);
        setPoId("");
        setPoAuto(false);
        setScanError(null);
        setScanDuplicate(null);
        setSaveMessage(null);
        setDuplicate(null);
        setAllowDuplicate(false);
        setView("scan");
    };
    const goList = async () => {
        setView("list");
        await h.load();
    };
    const goDeliveries = async () => {
        dc.setMessage(null);
        setView("deliveries");
        await dc.load();
    };
    // cases the manager still has to do something about, shown on the Invoices screen
    const openCases = dc.cases.filter((c) => c.status !== "closed").length;
    /** Opens the Deliveries screen on one case, from the matching screen. */
    const goToCase = async (id) => {
        setSelectedCase(id);
        setView("deliveries");
        await dc.load();
        await dc.refresh(id);
    };
    /** The dark rounded tab bar, the same shape Procurement uses. */
    const Tabs = () => (<div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex gap-1 rounded-full bg-ink-900 p-1.5">
        {[["list", "Invoices", null], ["deliveries", "Deliveries", openCases]].map(([id, label, badge]) => (
          <button key={id} type="button" onClick={() => (id === "list" ? goList() : goDeliveries())}
            className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-[15px] font-semibold transition-colors ${view === id ? "bg-gradient-to-r from-iris-600 to-iris-500 text-white" : "text-white/70 hover:text-white"}`}>
            {label}
            {badge ? <span className="rounded-full bg-rose-500 px-2 text-xs font-bold text-white">{badge}</span> : null}
          </button>))}
      </div>
      <div className="inline-flex items-center gap-1 rounded-full bg-white p-1.5">
        <span className="px-3 text-sm text-ink-500">Preview as</span>
        {[["manager", "Manager"], ["owner", "Owner"]].map(([id, label]) => (
          <button key={id} type="button" onClick={() => { setRole(id); if (id === "owner") h.load(); }}
            className={`rounded-full px-4 py-2 text-[15px] font-semibold transition-colors ${role === id ? "bg-gradient-to-r from-iris-600 to-iris-500 text-white" : "text-ink-600 hover:bg-ink-50"}`}>
            {label}</button>))}
      </div>
    </div>);

    const inFlow = view === "scan" || view === "review" || view === "match";

    // Keep the class name "procurement": it carries the font size, text colour and focus ring.
    return (<div className="procurement">
      {!inFlow && <Tabs/>}

      {role === "owner" && !inFlow ? (
        <OwnerPage history={h.history} loading={h.loading} message={h.message} onApprove={h.approve} onReject={h.reject} onPay={h.pay}
          cases={dc.cases.filter((c) => c.status === "with_owner")} casesBusy={dc.busy} caseMessage={dc.message}
          onSettleCase={dc.settle} onDecideCase={dc.decide}/>
      ) : (<>
        {inFlow && (<>
          <div className="mb-4"><Button onClick={goList}><ArrowLeft className="h-4 w-4"/> Back to invoices</Button></div>
          <Stepper step={view === "scan" ? 1 : view === "review" ? 2 : 3}/>

          {view === "scan" && fromDelivery && supplierId === fromDelivery.supplierId && (
            <p className="mb-4 rounded-[20px] bg-iris-50 p-4 text-[15px] text-ink-700">
              Bill for <strong>{fromDelivery.poNumber}</strong>{fromDelivery.supplierName && <> from <strong>{fromDelivery.supplierName}</strong></>}. Supplier and purchase order are already chosen.
            </p>)}
          {view === "scan" && (<ScanPage file={file} previewUrl={previewUrl} scanning={scanning} scanStage={scanStage} scanError={scanError} scanDuplicate={scanDuplicate} history={h.history} onFileChange={onFileChange} onScan={scanInvoice} onHistory={goList}/>)}

          {view === "review" && scanResult && (<ReviewPage lineItems={lineItems} supplier={supplier} onSupplier={setSupplier} billNumber={billNumber} onBillNumber={setBillNumber} header={header} onHeader={(patch) => setHeader((x) => ({ ...x, ...patch }))} totalAmount={totalAmount} scanResult={scanResult} previewUrl={previewUrl} onUpdateItem={updateItem} onToggleReview={toggleReview} onRemoveItem={removeItem} onAddItem={addItem} onNext={() => setView("match")} onRescan={resetAll} supplierId={supplierId} pos={pos} poId={poId} poAuto={poAuto} poSuggestion={poSuggestion} onPoId={choosePo} billVsPo={billVsPo}/>)}

          {view === "match" && scanResult && (<MatchPage lineItems={lineItems} supplier={supplier} billNumber={billNumber} header={header} totalAmount={totalAmount} suppliers={suppliers} supplierId={supplierId} onSupplierId={setSupplierId} pos={pos} poId={poId} onPoId={choosePo} poAuto={poAuto} poSuggestion={poSuggestion} poLines={poLines} rowMatches={rowMatches} overallMatch={overallMatch} onSetPoLine={setPoLine} dbError={dbError} duplicate={duplicate} allowDuplicate={allowDuplicate} onAllowDuplicate={setAllowDuplicate} saving={saving} saveMessage={saveMessage} onSave={saveInvoice} onBack={() => { setSaveMessage(null); setView("review"); }} onRescan={resetAll} onGoList={goList} onGoDeliveries={() => setView("deliveries")}/>)}
        </>)}

        {view === "list" && (<PaymentsPage history={h.history} loading={h.loading} message={h.message} selectedId={selectedInvoice} onSelect={setSelectedInvoice} onScan={resetAll} onRecheck={h.recheck} onReject={h.reject} onReopen={h.reopen} onSendForApproval={h.sendForApproval} onDelete={h.remove} onEditRows={(id) => { setExpandedInvoice(id); setView("history"); }} onDeliveries={goDeliveries} openCases={openCases}
          casesBusy={dc.busy} exceptionsKey={exceptionsKey} onGoToCase={goToCase}
          onOpenCase={async (kind, line, invoiceId) => {
              const x = await dc.open({ kind, po_line_id: line.po_line_id }, invoiceId);
              setExceptionsKey((k) => k + 1);
              if (x) goToCase(x.case_id);
          }}/>)}

        {view === "deliveries" && (<DeliveriesPage cases={dc.cases} candidates={dc.candidates} loading={dc.loading} busy={dc.busy} message={dc.message} on={dc} selectedId={selectedCase} onSelect={setSelectedCase}/>)}

        {view === "history" && (<HistoryPage history={h.history} loading={h.loading} expandedInvoice={expandedInvoice} onToggleExpand={setExpandedInvoice} onDelete={h.remove} onUpdateItem={h.updateItem} onToggleReview={h.toggleReview} onSaveInvoice={h.save} onRecheck={h.recheck} onReject={h.reject} onReopen={h.reopen} historySaveMessage={h.message} onExport={h.exportCsv} onBack={goList}/>)}
      </>)}
    </div>);
}

export default OcrPage;