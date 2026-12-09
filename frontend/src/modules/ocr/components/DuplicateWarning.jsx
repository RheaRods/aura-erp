import { AlertTriangle } from "lucide-react";

/** Shown when the same supplier + bill number is already saved. The box must be ticked to save anyway. */
export function DuplicateWarning({ duplicate, allow, onAllow }) {
    if (!duplicate)
        return null;
    const when = duplicate.uploaded_at ? ` on ${new Date(duplicate.uploaded_at).toLocaleDateString("en-IN")}` : "";
    return (<div className="mb-4 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
        <span>This bill number is already saved for this supplier (invoice #{duplicate.invoice_id}{when}).
          Saving it again could pay the same bill twice.</span>
      </p>
      <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-2xl bg-white px-4 py-3 font-semibold text-ink-900">
        <input type="checkbox" className="h-5 w-5 accent-iris-600" checked={allow} onChange={(e) => onAllow(e.target.checked)}/>
        I checked, this is a different bill. Save anyway.
      </label>
    </div>);
}