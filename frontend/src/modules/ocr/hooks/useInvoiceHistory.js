import { useState, useCallback } from "react";
import { loadInvoices, updateInvoiceInDb, deleteInvoiceInDb, recheckMatch, rejectInvoiceInDb, reopenInvoiceInDb, sendForApprovalInDb, approveInvoiceInDb, payInvoiceInDb } from "../api/ocrApi";
import { invoiceLabel } from "../utils/labels";
/** Everything the History screen does: load, edit rows, save, re-check the match, delete, export. */
export function useInvoiceHistory(onError) {
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState(null);
    const load = useCallback(async () => {
        setLoading(true);
        try {
            setHistory(await loadInvoices());
        }
        catch (err) {
            console.error("Failed to load history", err);
            onError(`Could not load saved invoices. ${err instanceof Error ? err.message : ""}`);
        }
        finally {
            setLoading(false);
        }
    }, [onError]);
    const updateItem = (invoiceId, itemId, field, value) => {
        setHistory((prev) => prev.map((invoice) => {
            if (invoice.id !== invoiceId)
                return invoice;
            return {
                ...invoice,
                invoice_items: invoice.invoice_items?.map((item) => {
                    if (item.id !== itemId)
                        return item;
                    if (field === "item_name" || field === "hsn_code")
                        return { ...item, [field]: value };
                    const numericValue = value === "" ? null : parseFloat(value);
                    return { ...item, [field]: Number.isNaN(numericValue) ? null : numericValue };
                }),
            };
        }));
    };
    const toggleReview = (invoiceId, itemId) => {
        setHistory((prev) => prev.map((invoice) => {
            if (invoice.id !== invoiceId)
                return invoice;
            return {
                ...invoice,
                invoice_items: invoice.invoice_items?.map((item) => item.id === itemId ? { ...item, needs_review: !item.needs_review } : item),
            };
        }));
    };
    /** Save the edited rows. If the invoice is linked to a PO the match is checked again straight away. */
    const save = async (invoice) => {
        setMessage(null);
        try {
            await updateInvoiceInDb(invoice);
            if (invoice.purchase_order_id) {
                const r = await recheckMatch(invoice);
                setMessage(`Changes saved. Match checked again: ${invoiceLabel(r.status)}.`);
            }
            else {
                setMessage("Changes saved successfully.");
            }
            await load();
        }
        catch (err) {
            setMessage(`Could not save changes. ${err instanceof Error ? err.message : "Please try again."}`);
        }
    };
    /** Run the 3-way match again (for example after goods were received later). Saves the on-screen rows first. */
    const recheck = async (invoice) => {
        setMessage(null);
        try {
            await updateInvoiceInDb(invoice);
            const r = await recheckMatch(invoice);
            setMessage(`Match checked again with today's receipts: ${invoiceLabel(r.status)}.`);
            await load();
        }
        catch (err) {
            setMessage(`Could not re-check the match. ${err instanceof Error ? err.message : "Please try again."}`);
        }
    };
    /** Reject a saved invoice. A reason is required. */
    const reject = async (invoice) => {
        const reason = window.prompt(`Why is this bill rejected? (${invoice.supplier}${invoice.bill_number ? `, Bill #${invoice.bill_number}` : ""})`);
        if (reason === null)
            return;
        if (!reason.trim()) {
            setMessage("Could not reject the invoice. Please write a reason.");
            return;
        }
        setMessage(null);
        try {
            await rejectInvoiceInDb(invoice.id, reason);
            setMessage("Invoice rejected. It no longer counts as already billed.");
            await load();
        }
        catch (err) {
            setMessage(`Could not reject the invoice. ${err instanceof Error ? err.message : "Please try again."}`);
        }
    };
    const reopen = async (invoice) => {
        setMessage(null);
        try {
            await reopenInvoiceInDb(invoice.id);
            setMessage("Invoice reopened.");
            await load();
        }
        catch (err) {
            setMessage(`Could not reopen the invoice. ${err instanceof Error ? err.message : "Please try again."}`);
        }
    };
    /** Run one approval / payment step, then reload the list. */
    const step = async (run, done, failed) => {
        setMessage(null);
        try {
            const result = await run();
            setMessage(typeof done === "function" ? done(result) : done);
            await load();
        }
        catch (err) {
            setMessage(`${failed} ${err instanceof Error ? err.message : "Please try again."}`);
        }
    };
    const sendForApproval = (invoice) => step(() => sendForApprovalInDb(invoice.id), "Sent to the owner for approval.", "Could not send the bill for approval.");
    const approve = (invoice) => step(() => approveInvoiceInDb(invoice.id, "Owner"), "Approved. The payment step is now open.", "Could not approve the bill.");
    const pay = (invoice, details) => step(() => payInvoiceInDb(invoice.id, details), (r) => (r && r.stock_updated && r.stock_updated.length ? `Marked as paid. Stock added: ${r.stock_updated.map((x) => `${x.item} +${x.qty} (now ${x.stock}${x.new_product ? ", new product added" : ""})`).join(", ")}.` : "Marked as paid."), "Could not mark the bill as paid.");
    const remove = async (id) => {
        const inv = history.find((i) => i.id === id);
        const label = inv ? `${inv.supplier}${inv.bill_number ? ` (Bill #${inv.bill_number})` : ""}` : "this invoice";
        if (!window.confirm(`Delete ${label}? Its line items will be deleted too. This cannot be undone.`))
            return;
        try {
            await deleteInvoiceInDb(id);
            setHistory((prev) => prev.filter((i) => i.id !== id));
            setMessage(null);
        }
        catch (err) {
            setMessage(`Could not delete the invoice. ${err instanceof Error ? err.message : "Please try again."}`);
            console.error("Delete failed", err);
        }
    };
    const exportCsv = () => {
        const rows = history.flatMap((invoice) => (invoice.invoice_items || []).map((item) => ({
            supplier: invoice.supplier,
            bill_number: invoice.bill_number,
            po_number: invoice.po_number ?? "",
            date: new Date(invoice.created_at).toLocaleDateString(),
            item: item.item_name,
            hsn: item.hsn_code || "",
            quantity: item.quantity ?? "",
            rate: item.rate ?? "",
            amount: item.amount ?? "",
            match: item.match_status ?? "",
            match_note: item.match_note ?? "",
            payment: invoice.payment_status ?? "",
            review: item.needs_review ? "Flagged" : "Clear",
        })));
        const headers = Object.keys(rows[0] || { supplier: "", bill_number: "", po_number: "", date: "", item: "", hsn: "", quantity: "", rate: "", amount: "", match: "", match_note: "", payment: "", review: "" });
        const csv = [headers, ...rows.map((row) => headers.map((h) => `"${String(row[h]).replace(/"/g, '""')}"`))]
            .map((row) => row.join(","))
            .join("\n");
        const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "aura-invoice-history.csv";
        link.click();
        URL.revokeObjectURL(url);
    };
    return { history, loading, message, load, updateItem, toggleReview, save, recheck, reject, reopen, sendForApproval, approve, pay, remove, exportCsv };
}