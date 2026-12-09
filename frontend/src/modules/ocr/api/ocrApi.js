// =====================================================================
// Everything the OCR screens need from the server, as small functions. Each one is ONE call to Laravel (/api/ocr/*),
// made through the shared frontend/src/lib/api.js (the only way modules talk to the backend).
// The rules (3-way match, duplicate check, payment status, totals) run in Laravel: backend/app/Modules/Ocr.
//
// Shapes (for reference)
//   Invoice  { id, supplier_id, purchase_order_id, supplier, bill_number, total_amount, created_at, invoice_date, po_number,
//        match_status, match_note, payment_status, invoice_items: [Item] }
//   Item   { id, item_name, hsn_code, quantity, rate, amount, confidence, needs_review, po_line_id, match_status, match_note }
//   PoLine   { id, line_number, item_description, quantity, unit_price, product_id, received, delivered, damaged, billed }
// =====================================================================
import sharedApi, { ApiError } from "../../../lib/api";

const PREFIX = "/api/ocr";

/** One call to /api/ocr/... Errors keep the server's own words (the first validation message if there is one). */
async function api(method, path, body) {
  try {
  const url = PREFIX + path;
  if (method === "GET") return await sharedApi.get(url);
  if (method === "POST") return await sharedApi.post(url, body);
  if (method === "PUT") return await sharedApi.put(url, body);
  if (method === "DELETE") return await sharedApi.delete(url);
  throw new Error(`Unknown method ${method}`);
  } catch (e) {
  if (e instanceof ApiError && e.data && e.data.errors) {
    const first = Object.values(e.data.errors)[0];
    if (Array.isArray(first) && first[0]) e.message = first[0];
  }
  throw e;
  }
}

import { nameContainment } from "../utils/match";

/** Step 1 (normal way): the bill PHOTO goes to Laravel, which asks the vision reader (Groq) for the rows. Nothing is saved. */
export function extractFromImage({ image_base64, image_mime }) {
  return api("POST", "/scan", { image_base64, image_mime });
}
/** Step 1 (backup way): text read from the image by Tesseract in the browser. Used only if the picture could not be read. */
export function extractLineItems(ocrText) {
  return api("POST", "/scan", { ocr_text: ocrText });
}
export const fetchSuppliers = () => api("GET", "/suppliers");
export const fetchPurchaseOrders = (supplierId) => api("GET", `/suppliers/${supplierId}/purchase-orders`);
/** The lines of one PO with what arrived and what was already billed (rejected bills are not counted). */
export const fetchDeliverySummary = () => api("GET", "/delivery-summary");
export const fetchPoLines = (poId) => api("GET", `/purchase-orders/${poId}/lines`);
const lookup = (billNumber, billDate, supplierId) => {
  const q = new URLSearchParams({ bill_number: billNumber });
  if (billDate)
    q.set("bill_date", billDate);
  if (supplierId !== undefined)
    q.set("supplier_id", String(supplierId));
  return api("GET", `/invoices/lookup?${q.toString()}`);
};
/** A saved invoice with the same supplier and bill number (null if none). The server ignores spaces/capitals, other financial years and rejected bills. */
export async function findDuplicateInvoice(supplierId, billNumber, billDate) {
  if (!billNumber.trim())
    return null;
  const hit = (await lookup(billNumber, billDate, supplierId))[0];
  return hit ? { invoice_id: hit.invoice_id, uploaded_at: hit.uploaded_at } : null;
}
/** Used right after a bill is read, before anything is shown: same bill number AND the same supplier (name read from the bill vs saved supplier). */
export async function findDuplicateByBill(billNumber, supplierName, _suppliers, billDate) {
  const bill = (billNumber || "").trim();
  if (!bill || !supplierName)
    return null;
  for (const r of await lookup(bill, billDate)) {
    if (nameContainment(supplierName, r.supplier) > 0.65) {
      return { invoice_id: r.invoice_id, uploaded_at: r.uploaded_at, supplier: r.supplier, bill_number: bill };
    }
  }
  return null;
}
/** Step 3: save. Laravel runs the 3-way match itself and fills the match columns, the product ids and the payment status. */
export async function saveInvoiceToDb(a) {
  const h = a.header;
  return api("POST", "/invoices", {
    supplier_id: a.supplierId,
    purchase_order_id: a.purchaseOrderId,
    bill_number: a.billNumber,
    file_name: a.fileName,
    allow_duplicate: a.allowDuplicate ?? false,
    supplier_name: a.supplierName ?? null,
    reader_name: a.readerName ?? null,
    header: {
      invoice_date: h.invoice_date ?? null, due_date: h.due_date ?? null, po_number: h.po_number ?? null,
      supplier_gstin: h.supplier_gstin ?? null, payment_mode: h.payment_mode ?? null, subtotal: h.subtotal ?? null,
      discount_total: h.discount_total ?? null, tax_total: h.tax_total ?? null, grand_total: h.grand_total ?? null,
      // more details read from the bill
      supplier_pan: h.supplier_pan ?? null, supplier_phone: h.supplier_phone ?? null, supplier_email: h.supplier_email ?? null,
      supplier_address: h.supplier_address ?? null, bill_to_name: h.bill_to_name ?? null, bill_to_address: h.bill_to_address ?? null,
      bill_to_gstin: h.bill_to_gstin ?? null, ship_to_name: h.ship_to_name ?? null, ship_to_address: h.ship_to_address ?? null,
      place_of_supply: h.place_of_supply ?? null, payment_terms: h.payment_terms ?? null, cgst_total: h.cgst_total ?? null,
      sgst_total: h.sgst_total ?? null, igst_total: h.igst_total ?? null, round_off: h.round_off ?? null,
      bank_name: h.bank_name ?? null, bank_account_name: h.bank_account_name ?? null, bank_account_no: h.bank_account_no ?? null,
      bank_ifsc: h.bank_ifsc ?? null,
    },
    items: a.items.map((i) => ({
      item_name: i.item_name, hsn_code: i.hsn_code, unit: i.unit ?? null, gst_rate: i.gst_rate ?? null, quantity: i.quantity, rate: i.rate, amount: i.amount,
      confidence: i.confidence, needs_review: i.needs_review ?? false, auto_fixed: i.auto_fixed ?? false,
      fix_note: i.fix_note ?? null, po_line_id: i.po_line_id ?? null,
    })),
  });
}
export const loadInvoices = () => api("GET", "/invoices");
/** Saves the corrected rows. The match is NOT re-run here, see recheckMatch. */
export function updateInvoiceInDb(invoice) {
  return api("PUT", `/invoices/${invoice.id}`, {
    items: (invoice.invoice_items || []).filter((i) => i.id).map((i) => ({
      id: i.id, item_name: i.item_name, hsn_code: i.hsn_code || null, quantity: i.quantity, rate: i.rate, amount: i.amount, needs_review: i.needs_review ?? false,
    })),
  });
}
/** Runs the 3-way match again with the goods receipts and earlier invoices as they are NOW. */
export async function recheckMatch(invoice) {
  const inv = await api("POST", `/invoices/${invoice.id}/recheck`);
  return { status: inv.match_status ?? "not_matched", invoice: inv };
}
export const rejectInvoiceInDb = (id, reason) => api("POST", `/invoices/${id}/reject`, { reason: reason.trim() });
export const reopenInvoiceInDb = (id) => api("POST", `/invoices/${id}/reopen`);
export const sendForApprovalInDb = (id) => api("POST", `/invoices/${id}/send-for-approval`);
export const approveInvoiceInDb = (id, by) => api("POST", `/invoices/${id}/approve`, { approved_by: by || null });
export const payInvoiceInDb = (id, { method, reference, paidOn }) => api("POST", `/invoices/${id}/pay`, { method, reference: reference || null, paid_on: paidOn || null });
export const deleteInvoiceInDb = (id) => api("DELETE", `/invoices/${id}`);

// ---------------------------------------------------------------- delivery exceptions
// Damaged goods and short deliveries. Everything below is for the MANAGER and the OWNER.
// A supplier never opens any screen of AURA: they are emailed, they reply in their own inbox, and the manager
// types that reply in here.
//
// Case { case_id, case_number, case_type:'damaged'|'short', status, stage, po_number, item_name,
//        quantity_ordered/received/accepted/damaged/outstanding/invoiced, open_value, commitments[],
//        emails[], blocked_stock[], events[], close_blockers[], mail_enabled }

/** Why one bill is on hold, line by line, for the matching screen. */
export const fetchInvoiceExceptions = (invoiceId) => api("GET", `/invoices/${invoiceId}/exceptions`);
export const loadDeliveryCases = () => api("GET", "/delivery-cases");
/** Problems with no case yet, read from the goods receipts and the PO lines. */
export const loadCaseCandidates = () => api("GET", "/delivery-cases/candidates");
export const loadOwnerCases = () => api("GET", "/delivery-cases/for-owner");
export const loadCase = (id) => api("GET", `/delivery-cases/${id}`);
/** Goods held apart because they failed inspection. Never usable stock. */
export const loadBlockedStock = (openOnly = true) => api("GET", `/blocked-stock?open_only=${openOnly ? 1 : 0}`);

export const openDeliveryCase = ({ kind, poLineId, invoiceId, createdBy }) =>
  api("POST", "/delivery-cases", { kind, po_line_id: poLineId, invoice_id: invoiceId || null, created_by: createdBy || null });

/** The wording AURA suggests. Nothing is sent by this call. */
export const draftCaseEmail = (id, purpose = "enquiry") => api("GET", `/delivery-cases/${id}/draft-email?purpose=${purpose}`);
/** Sends the wording the manager approved. It fails loudly if the mail server did not take it. */
export const sendCaseEmail = (id, { subject, body, purpose, approvedBy }) =>
  api("POST", `/delivery-cases/${id}/send-email`, { subject, body, purpose: purpose || "enquiry", approved_by: approvedBy || null });

/** What the supplier wrote back, typed in by the manager. replyId ties it to an email AURA read in. */
export const recordSupplierResponse = (id, { response, remarks, commitments, recordedBy, replyId }) =>
  api("POST", `/delivery-cases/${id}/response`, { response, remarks: remarks || null, commitments: commitments || [], recorded_by: recordedBy || null, reply_id: replyId || null });

/** Reads the mailbox now instead of waiting for the schedule. */
export const checkSupplierReplies = () => api("POST", "/delivery-cases/check-replies", {});

/** The manager says this email was not an answer. */
export const ignoreReply = (id, replyId, by) =>
  api("POST", `/delivery-cases/${id}/replies/${replyId}/ignore`, { by: by || null });
export const addCommitment = (id, { kind, quantity, promisedDate, remarks, recordedBy }) =>
  api("POST", `/delivery-cases/${id}/commitments`, { kind, quantity, promised_date: promisedDate || null, remarks: remarks || null, recorded_by: recordedBy || null });
export const acceptCommitment = (id, commitmentId, by) => api("POST", `/delivery-cases/${id}/commitments/${commitmentId}/accept`, { by: by || null });
export const cancelCommitment = (id, commitmentId, reason, by) =>
  api("POST", `/delivery-cases/${id}/commitments/${commitmentId}/cancel`, { reason: reason.trim(), by: by || null });
/** What actually arrived or was collected, not what was promised. */
export const fulfilCommitment = (id, commitmentId, { quantity, quantityRejected, happenedOn, by }) =>
  api("POST", `/delivery-cases/${id}/commitments/${commitmentId}/fulfil`,
    { quantity, quantity_rejected: quantityRejected || 0, happened_on: happenedOn || null, by: by || null });
/** What happened to goods being held: returned, scrapped or written off. */
export const clearBlockedStock = (id, blockedId, { quantity, status, notes, by }) =>
  api("POST", `/delivery-cases/${id}/blocked/${blockedId}/clear`, { quantity, status, notes: notes || null, by: by || null });

export const escalateCase = (id, note, by) => api("POST", `/delivery-cases/${id}/escalate`, { note: note || null, by: by || null });
export const decideCase = (id, decision, reason, decidedBy) =>
  api("POST", `/delivery-cases/${id}/decide`, { decision, reason, decided_by: decidedBy || null });
export const settleCase = (id, { settlementType, reference, amount, recordedBy }) =>
  api("POST", `/delivery-cases/${id}/settle`, { settlement_type: settlementType, reference: reference || null, amount: amount ?? null, recorded_by: recordedBy || null });
export const closeCase = (id, reason, by) => api("POST", `/delivery-cases/${id}/close`, { reason: reason.trim(), by: by || null });
export const correctCaseQuantity = (id, { field, value, reason, by }) =>
  api("POST", `/delivery-cases/${id}/correct`, { field, value, reason, by: by || null });

// ---- the allowed small shortage, set by the owner
export const loadTolerances = () => api("GET", "/tolerances");
export const saveTolerance = (t) => api("POST", "/tolerances", t);
export const removeTolerance = (id, by) => api("DELETE", `/tolerances/${id}?by=${encodeURIComponent(by || "")}`);