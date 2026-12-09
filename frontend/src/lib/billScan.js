// Procurement -> Accounts: "Scan the bill" for one delivery.
// Procurement calls openBillScan(); App.jsx switches to the Accounts page; the Invoices page reads the
// supplier and purchase order with pendingBillScan() and starts on its Scan step with both chosen.

let pending = null;

/** Opens the Accounts scanner for this supplier and purchase order. */
export function openBillScan({ supplierId, poId, poNumber, supplierName }) {
  pending = { supplierId, poId, poNumber, supplierName };
  window.dispatchEvent(new CustomEvent('aura:open-page', { detail: 'accounts' }));
}

/** What Procurement asked for, or null. Read it while the page starts, then call clearBillScan(). */
export function pendingBillScan() {
  return pending;
}

export function clearBillScan() {
  pending = null;
}
