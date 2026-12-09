export const ROW_LABEL = {
    matched: "✓ Matches",
    qty_mismatch: "Qty differs",
    rate_mismatch: "Rate differs",
    not_on_po: "Not on PO",
    not_received: "Not received yet",
    not_matched: "—",
};
export const INVOICE_LABEL = {
    matched: "✓ Matched",
    mismatch: "On hold",
    needs_review: "Check details",
    not_matched: "Not matched",
};
/** Label for the whole invoice; a clean match that does not cover the whole order is shown as partly delivered. */
export function invoiceLabel(status, partlyDelivered = false) {
    if (!status)
        return "";
    if (status === "matched" && partlyDelivered)
        return "✓ Matched · partly delivered";
    return INVOICE_LABEL[status] ?? status;
}
/** Payment status as stored (processing / pending / awaiting_approval / approved / paid / rejected), in words a manager uses. */
const PAYMENT_LABEL = { processing: "On hold", pending: "Matched", awaiting_approval: "With owner", approved: "Approved", paid: "Paid", rejected: "Rejected" };
export function paymentLabel(status) {
    if (!status)
        return "";
    return PAYMENT_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
}