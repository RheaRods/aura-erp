import { useState, useCallback } from "react";
import {
    loadDeliveryCases, loadCaseCandidates, loadCase, openDeliveryCase, draftCaseEmail, sendCaseEmail,
    recordSupplierResponse, addCommitment, acceptCommitment, cancelCommitment, fulfilCommitment,
    clearBlockedStock, escalateCase, decideCase, settleCase, closeCase, correctCaseQuantity,
    loadBlockedStock, checkSupplierReplies, ignoreReply,
} from "../api/ocrApi";

/**
 * Everything the Deliveries screen does: load the cases and the problems that have no case yet, then every
 * action on a case. One place, so the manager screen and the owner screen never drift apart.
 * Each action asks Laravel, puts the answer back in the list, and leaves one short message on the screen.
 */
export function useDeliveryCases(onError) {
    const [cases, setCases] = useState([]);
    const [candidates, setCandidates] = useState([]);
    // Goods failing inspection are held from the goods receipt onwards, before any case exists, so the
    // held total is loaded on its own rather than summed from the cases.
    const [blocked, setBlocked] = useState([]);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    // Reading the mailbox has a state of its own. Sharing `busy` with the case actions disabled every
    // button on the screen - including "Write again" - for as long as Gmail took to answer.
    const [checking, setChecking] = useState(false);
    const [message, setMessage] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [list, todo, held] = await Promise.all([
                loadDeliveryCases(), loadCaseCandidates(),
                // never let the held total stop the screen loading
                loadBlockedStock(true).catch(() => []),
            ]);
            setCases(list);
            setCandidates(todo);
            setBlocked(held);
        }
        catch (err) {
            const text = err instanceof Error ? err.message : "";
            // the tables may not be there yet; say so in plain words instead of a red error
            if (/delivery_cases|blocked_stock|tolerance_settings|relation|does not exist|42P01/i.test(text))
                onError("The delivery tables are not in the database yet. Run docs/migrations/delivery_exceptions_apply.sql.");
            else
                onError(`Could not load the delivery cases. ${text}`);
        }
        finally {
            setLoading(false);
        }
    }, [onError]);

    const put = (updated) => setCases((prev) => {
        const without = prev.filter((c) => c.case_id !== updated.case_id);
        return [updated, ...without].sort((a, b) => b.case_id - a.case_id);
    });

    /** Runs one action, puts the returned case back in the list and refreshes what still needs a case. */
    const step = async (run, done) => {
        setBusy(true);
        setMessage(null);
        try {
            const updated = await run();
            if (updated && updated.case_id)
                put(updated);
            setCandidates(await loadCaseCandidates());
            // opening a case or clearing a hold changes what is being held
            setBlocked(await loadBlockedStock(true).catch(() => []));
            setMessage({ type: "ok", text: typeof done === "function" ? done(updated) : done });
            return updated;
        }
        catch (err) {
            setMessage({ type: "err", text: err instanceof Error ? err.message : "Please try again." });
            return null;
        }
        finally {
            setBusy(false);
        }
    };

    /** Opens one case and brings back the full case, so the screen can go straight to it. */
    const refresh = async (id) => { try { put(await loadCase(id)); } catch { /* the list already has it */ } };

    return {
        cases, candidates, blocked, loading, busy, checking, message, load, setMessage, refresh,

        open: (c, invoiceId) => step(
            () => openDeliveryCase({ kind: c.kind, poLineId: c.po_line_id, invoiceId, createdBy: "Manager" }),
            (x) => `Case ${x.case_number} opened.${x.case_type === "damaged"
                ? ` The ${x.quantity_damaged} rejected units are being held apart and are not stock.`
                : ""} Next: check the email and send it.`),

        draftEmail: (id, purpose) => draftCaseEmail(id, purpose),

        /**
         * The reply comes back before the mail server is contacted, so the email is recorded here as
         * "sending". A few seconds later the case is fetched again to pick up whether it went or was
         * refused - the manager is not waiting on it either way.
         */
        sendEmail: async (id, d) => {
            const out = await step(() => sendCaseEmail(id, d),
                (x) => `Message handed to the mail server for ${x.supplier}. The history will show it as sent once it goes.`);
            // looked at twice, so a slow mail server still ends in "sent" or "failed" on screen
            if (out) { setTimeout(() => refresh(id), 5000); setTimeout(() => refresh(id), 15000); }

            return out;
        },

        recordResponse: (id, d) => step(() => recordSupplierResponse(id, d),
            (x) => (x.status === "with_owner"
                ? "Recorded. The supplier cannot fulfil this, so it has gone to the owner to decide."
                : "Recorded. The promised dates are now being tracked.")),

        /**
         * Reads the mailbox now. Any new reply appears on its case for a manager to check.
         *
         * quiet is for the automatic check that runs on a timer while the screen is open: it says nothing
         * and disables nothing unless it actually finds something, so the page does not flash a message
         * and grey out its buttons once a minute behind the manager's back.
         */
        checkReplies: async ({ quiet = false } = {}) => {
            if (!quiet) { setChecking(true); setMessage(null); }
            try {
                const r = await checkSupplierReplies();
                if (r.added > 0) await load();
                if (!quiet || r.added > 0) setMessage({ type: "ok", text: r.message });
                return r;
            }
            catch (err) {
                // a failed background check stays silent; the manager can press the button for the reason
                if (!quiet) setMessage({ type: "err", text: err instanceof Error ? err.message : "Could not read the mailbox." });
                return null;
            }
            finally { if (!quiet) setChecking(false); }
        },

        ignoreReply: (id, replyId) => step(() => ignoreReply(id, replyId, "Manager"),
            "Marked as not an answer. It will stop asking for attention."),

        addCommitment: (id, d) => step(() => addCommitment(id, d), "Added. The new date is being tracked."),
        acceptDate: (id, cid) => step(() => acceptCommitment(id, cid, "Manager"), "Date accepted."),
        cancelDate: (id, cid, reason) => step(() => cancelCommitment(id, cid, reason, "Manager"),
            "Cancelled, and the reason is kept. The purchase order and the rejected goods are untouched. "
            + "Send the supplier a cancellation email if you have not already."),
        fulfil: (id, cid, d) => step(() => fulfilCommitment(id, cid, d),
            (x) => "Recorded what actually happened." + (x.close_blockers && x.close_blockers.length
                ? " Something is still open, see the case." : " The case can now be closed.")),
        clearBlocked: (id, bid, d) => step(() => clearBlockedStock(id, bid, d),
            "Recorded. Those goods are no longer being held, and they never became stock."),

        escalate: (id, note) => step(() => escalateCase(id, note, "Manager"), "Sent to the owner to decide."),
        decide: (id, decision, reason) => step(() => decideCase(id, decision, reason, "Owner"), "Decision recorded."),
        settle: (id, d) => step(() => settleCase(id, d),
            (x) => (x.settlement_type === "none" ? "Recorded that no money adjustment is due."
                : `Recorded. ${x.settlement_type === "credit_note" ? "Credit note" : "Refund"} ${x.settlement_reference}.`)),
        close: (id, reason) => step(() => closeCase(id, reason, "Manager"), (x) => `Case ${x.case_number} closed.`),
        correct: (id, d) => step(() => correctCaseQuantity(id, d), "Corrected. The old value is kept in the history."),
    };
}