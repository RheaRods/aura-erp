import { StatusBadge } from "@/modules/procurement/components/ui";
import { ROW_LABEL, invoiceLabel } from "../utils/labels";

/** Coloured pill for a bill row (kind="row") or for the whole invoice (kind="invoice"). */
const TONE = {
    matched: "green", qty_mismatch: "red", rate_mismatch: "red", not_on_po: "red",
    not_received: "amber", not_matched: "slate", mismatch: "red", needs_review: "amber",
};
export function MatchBadge({ status, note, kind = "row", partly = false, dark = false }) {
    const s = status || "not_matched";
    const text = kind === "row" ? (ROW_LABEL[s] ?? s) : invoiceLabel(s, partly);
    return <span title={note || ""}><StatusBadge dark={dark} tone={TONE[s] || "slate"} label={String(text).replace(/^[✓✕!]\s*/, "")}/></span>;
}