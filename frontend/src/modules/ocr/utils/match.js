// =====================================================================
// 3-way match: PO (what we ordered) vs GRN (what arrived) vs Invoice (what is billed)
// Pure functions, no database calls, easy to test and to port to Laravel later.
//
// Rules (all done in code, never by AI):
//   1. A bill row must be on the PO (otherwise: not_on_po)
//   2. Something must have been accepted at the goods receipt (otherwise: not_received)
//   3. Billed qty must not be more than what is still left to bill:
//         left = accepted - already billed on earlier invoices      (and also <= ordered - already billed)
//   4. Billed rate must equal the PO rate (within 1 paisa)
// =====================================================================
const EMPTY_ROW = {
    status: "not_matched", note: null, po_quantity: null, received_quantity: null, po_rate: null,
    excess_amount: null, progress: null, remaining: null,
};
const TOL = 0.0005;
export const money = (n) => `₹${n.toFixed(2)}`;
export const qty = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, ""));
function tokens(s) {
    return new Set(s.toLowerCase().replace(/(\d)([a-z])/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2").replace(/[^a-z0-9]+/g, " ").split(" ").filter((t) => t.length > 1 || /\d/.test(t)));
}
/** 0..1 how alike two item names are (shared words / all words). */
export function nameSimilarity(a, b) {
    const x = tokens(a), y = tokens(b);
    if (!x.size || !y.size)
        return 0;
    let shared = 0;
    x.forEach((t) => { if (y.has(t))
        shared++; });
    return shared / (x.size + y.size - shared);
}
/** How much of the SHORTER name is found in the other (good for company names with extra words like "Branch ..."). */
export function nameContainment(a, b) {
    const x = tokens(a), y = tokens(b);
    if (!x.size || !y.size)
        return 0;
    let shared = 0;
    x.forEach((t) => { if (y.has(t))
        shared++; });
    if (shared < 2 && Math.min(x.size, y.size) > 1)
        return 0; // one common word like "traders" is not enough
    return shared / Math.min(x.size, y.size);
}
/** Best PO line for an invoice row name that is not already used by another row, or null. */
export function suggestPoLine(itemName, lines, usedIds) {
    let best = null;
    let bestScore = 0.34;
    for (const l of lines) {
        if (usedIds.has(l.id))
            continue;
        const s = nameSimilarity(itemName, l.item_description);
        if (s > bestScore) {
            best = l;
            bestScore = s;
        }
    }
    return best;
}
/** Compare one invoice row with its PO line (line.billed = everything billed before this row). */
export function compareRow(item, line, poChosen) {
    if (!poChosen)
        return EMPTY_ROW;
    if (!line)
        return { ...EMPTY_ROW, status: "not_on_po", note: "This item is not on the selected PO." };
    const base = { po_quantity: line.quantity, received_quantity: line.received, po_rate: line.unit_price };
    // nothing usable arrived
    if (line.received <= 0) {
        const note = line.delivered > 0 && line.damaged > 0
            ? `All ${qty(line.delivered)} delivered were damaged, so nothing was accepted.`
            : "Nothing has been received for this PO line yet.";
        return { ...EMPTY_ROW, ...base, status: "not_received", note };
    }
    const q = item.quantity;
    const leftToBill = Math.max(0, line.received - line.billed); // accepted, not yet billed
    const leftOnOrder = Math.max(0, line.quantity - line.billed); // ordered, not yet billed
    const allowed = Math.min(leftToBill, leftOnOrder);
    const problems = [];
    let status = "matched";
    let excess = 0;
    if (q === null || !(q > 0)) {
        problems.push("Invoice quantity is missing.");
        status = "qty_mismatch";
    }
    else if (q > allowed + TOL) {
        status = "qty_mismatch";
        const extra = q - allowed;
        if (q > leftToBill + TOL) {
            const parts = [`${qty(line.received)} accepted`];
            if (line.damaged > 0)
                parts.push(`${qty(line.damaged)} damaged`);
            if (line.billed > 0)
                parts.push(`${qty(line.billed)} already billed on earlier invoices`);
            problems.push(`Billed ${qty(q)} but only ${qty(leftToBill)} left to bill (${parts.join(", ")}).`);
        }
        else {
            const parts = [`${qty(line.quantity)} ordered`];
            if (line.billed > 0)
                parts.push(`${qty(line.billed)} already billed on earlier invoices`);
            problems.push(`Billed ${qty(q)} but only ${qty(leftOnOrder)} left on the order (${parts.join(", ")}).`);
        }
        const extraAmount = extra * line.unit_price;
        excess += extraAmount;
        problems.push(`${qty(extra)} extra × ${money(line.unit_price)} = ${money(extraAmount)}.`);
    }
    if (item.rate === null) {
        problems.push("Invoice rate is missing.");
        if (status === "matched")
            status = "rate_mismatch";
    }
    else if (Math.abs(item.rate - line.unit_price) > 0.01) {
        const diff = item.rate - line.unit_price;
        problems.push(`Billed rate ${money(item.rate)} but the PO rate is ${money(line.unit_price)}.`);
        if (diff > 0 && q !== null && q > 0) {
            const over = diff * Math.min(q, allowed > 0 ? allowed : q);
            excess += over;
            problems.push(`${money(diff)} extra × ${qty(Math.min(q, allowed > 0 ? allowed : q))} = ${money(over)}.`);
        }
        if (status === "matched")
            status = "rate_mismatch";
    }
    const billedTotal = line.billed + (q !== null && q > 0 ? q : 0);
    const remaining = Math.max(0, line.quantity - billedTotal);
    const progress = `Billed ${qty(billedTotal)} of ${qty(line.quantity)} ordered` + (remaining > TOL ? ` · ${qty(remaining)} still to come` : " · complete");
    return {
        ...base,
        status,
        note: problems.length ? problems.join(" ") : null,
        excess_amount: excess > 0 ? Math.round(excess * 100) / 100 : null,
        progress,
        remaining,
    };
}
/**
 * Compare every bill row. Two rows pointing at the same PO line are counted together,
 * so they cannot each pass alone and together bill more than what is allowed.
 */
export function compareAll(items, lines, poChosen) {
    const usedOnThisBill = new Map();
    return items.map((it) => {
        const line = it.po_line_id ? lines.find((l) => l.id === it.po_line_id) || null : null;
        if (!line)
            return compareRow(it, null, poChosen);
        const before = usedOnThisBill.get(line.id) || 0;
        const result = compareRow(it, { ...line, billed: line.billed + before }, poChosen);
        if (it.quantity !== null && it.quantity > 0)
            usedOnThisBill.set(line.id, before + it.quantity);
        return result;
    });
}
/** Overall result for the whole invoice. */
export function invoiceStatus(rows, poChosen, anyNeedsReview) {
    if (!poChosen || rows.length === 0)
        return "not_matched";
    if (rows.some((r) => r.status !== "matched"))
        return "mismatch";
    return anyNeedsReview ? "needs_review" : "matched";
}
/** Total rupees billed above what the PO and the goods receipts allow. */
export function totalExcess(rows) {
    return Math.round(rows.reduce((s, r) => s + (r.excess_amount || 0), 0) * 100) / 100;
}
/** PO lines (or parts of them) that this bill does not cover and earlier bills did not cover either. */
export function stillToCome(lines, items) {
    const onThisBill = new Map();
    for (const it of items) {
        if (it.po_line_id && it.quantity !== null && it.quantity > 0) {
            onThisBill.set(it.po_line_id, (onThisBill.get(it.po_line_id) || 0) + it.quantity);
        }
    }
    return lines
        .map((line) => ({ line, remaining: line.quantity - line.billed - (onThisBill.get(line.id) || 0) }))
        .filter((r) => r.remaining > TOL);
}
/** Damaged goods per PO line and the money the supplier owes back for them (damaged qty × PO rate). */
export function damagedBalance(lines) {
    const rows = lines
        .filter((l) => l.damaged > TOL)
        .map((l) => ({ line: l, units: l.damaged, balance: Math.round(l.damaged * l.unit_price * 100) / 100 }));
    return { rows, total: Math.round(rows.reduce((s, r) => s + r.balance, 0) * 100) / 100 };
}

// ---------------------------------------------------------------------
// Finding the PO from the number printed on the bill, and the three separate checks
// ---------------------------------------------------------------------
/** Same PO number in the eyes of a person: capital letters, no spaces, all dashes alike. */
export const normPo = (s) => String(s ?? "").toUpperCase().replace(/[\s‐-―_]+/g, "-").replace(/-+/g, "-").trim();
// characters that OCR often mixes up: a wrong guess between these costs much less than a different character
const LOOKALIKE = ["O0", "I1", "L1", "S5", "B8", "Z2", "G6"];
const subCost = (x, y) => (x === y ? 0 : LOOKALIKE.includes(x + y) || LOOKALIKE.includes(y + x) ? 0.25 : 1);
function editDistance(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++)
        dp[0][j] = j;
    for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++)
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + subCost(a[i - 1], b[j - 1]));
    return dp[a.length][b.length];
}
/**
 * Look for the printed PO number among the POs of the supplier.
 *   exact      : one PO has exactly that number            -> safe to select by itself
 *   suggestion : no exact one, but one is almost the same  -> only ASK the user (OCR may have misread a character)
 */
export function findPoByNumber(pos, printed) {
    const want = normPo(printed);
    if (!want || !pos.length)
        return { exact: null, suggestion: null };
    const exact = pos.filter((p) => normPo(p.po_number) === want);
    if (exact.length === 1)
        return { exact: exact[0], suggestion: null };
    if (exact.length > 1)
        return { exact: null, suggestion: null };
    const ranked = pos.map((p) => ({ p, d: editDistance(want, normPo(p.po_number)) })).sort((x, y) => x.d - y.d);
    const [first, second] = ranked;
    // one clearly closest PO, within two characters: suggest it (the user still has to confirm)
    const clear = first && first.d <= 2 && (!second || second.d - first.d >= 0.5);
    return { exact: null, suggestion: clear ? first.p : null };
}
/** Check 1: PO against goods received. Looks only at the warehouse side, never at the bill. */
export function poVsGoods(lines) {
    return lines.map((l) => {
        const over = l.received - l.quantity;
        let state = "ok", text = "Fully received";
        if (l.delivered <= 0) {
            state = "warn";
            text = "Nothing received yet";
        }
        else if (l.received <= 0) {
            state = "bad";
            text = "Everything received was damaged";
        }
        else if (over > TOL) {
            state = "warn";
            text = `${qty(over)} more than ordered`;
        }
        else if (l.quantity - l.received > TOL) {
            state = "warn";
            text = `Short by ${qty(l.quantity - l.received)}`;
        }
        else if (l.damaged > TOL) {
            state = "warn";
            text = `${qty(l.damaged)} damaged`;
        }
        if (state !== "ok" && l.damaged > TOL && !text.includes("damaged"))
            text += ` (${qty(l.damaged)} damaged)`;
        return { line: l, state, text };
    });
}
/** Checks 2 and 3 for every bill row: goods received against the bill, and PO against the bill. */
export function billChecks(items, lines) {
    const used = new Map();
    return items.map((it) => {
        const line = it.po_line_id ? lines.find((l) => l.id === it.po_line_id) || null : null;
        if (!line) {
            return { line: null,
                grn: { state: "bad", text: "Not on the PO, so no goods were expected for it." },
                po: { state: "bad", text: "This item is not on the PO." } };
        }
        const before = used.get(line.id) || 0;
        const billedBefore = line.billed + before;
        const q = it.quantity;
        if (q !== null && q > 0)
            used.set(line.id, before + q);
        // check 2: goods received vs bill
        const leftToBill = Math.max(0, line.received - billedBefore);
        let grn;
        if (line.received <= 0)
            grn = { state: "bad", text: line.delivered > 0 ? "All goods received were damaged. Nothing can be billed." : "Nothing received yet, but the bill charges for it." };
        else if (q === null || !(q > 0))
            grn = { state: "bad", text: "Bill quantity is missing." };
        else if (q > leftToBill + TOL) {
            const extra = q - leftToBill;
            grn = { state: "bad", text: `Received ${qty(leftToBill)}${billedBefore > 0 ? " (not yet billed)" : ""}, billed ${qty(q)}. ${qty(extra)} extra = ${money(extra * line.unit_price)} overcharged.` };
        }
        else
            grn = { state: "ok", text: `Billed ${qty(q)}, received ${qty(leftToBill)}${billedBefore > 0 ? " (not yet billed)" : ""}.` };
        // check 3: PO vs bill (rate and quantity ordered)
        const leftOnOrder = Math.max(0, line.quantity - billedBefore);
        const problems = [];
        if (item_rateBad(it, line))
            problems.push(it.rate === null ? "Bill rate is missing." : `Rate ${money(it.rate)} on the bill, ${money(line.unit_price)} on the PO.`);
        if (q !== null && q > leftOnOrder + TOL)
            problems.push(`Billed ${qty(q)}, only ${qty(leftOnOrder)} left on the order.`);
        const po = problems.length ? { state: "bad", text: problems.join(" ") }
            : { state: "ok", text: `Rate ${money(line.unit_price)} as agreed. Ordered ${qty(line.quantity)}.` };
        return { line, grn, po };
    });
}
function item_rateBad(it, line) {
    return it.rate === null || Math.abs(it.rate - line.unit_price) > 0.01;
}