import { useEffect, useState } from "react";
import { Plus, Trash2, Loader2, Check } from "lucide-react";
import { Button, Card, Field, inputClass, LoadState } from "@/modules/procurement/components/ui";
import { loadTolerances, saveTolerance, removeTolerance } from "../api/ocrApi";

/**
 * The allowed small shortage, set by the OWNER.
 * A tolerance never means the missing goods arrived: the shortage is still recorded and nothing is added to
 * stock. It only decides whether the supplier is chased. Quantity tolerance is not price tolerance, and
 * changing it never changes a purchase order or a bill that already exists.
 */
const SCOPES = [["global", "Everything"], ["category", "One category"], ["product", "One product"]];
const EMPTY = { scope: "global", scope_value: "", tolerance_type: "quantity", tolerance_value: "0" };

export default function ToleranceSettings() {
    const [rows, setRows] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [ok, setOk] = useState(null);
    const [adding, setAdding] = useState(false);
    const [form, setForm] = useState(EMPTY);

    useEffect(() => {
        loadTolerances().then(setRows).catch((e) => setError(e instanceof Error ? e.message : "Could not load."));
    }, []);

    const run = async (fn, done) => {
        setBusy(true);
        setError(null);
        setOk(null);
        try {
            setRows(await fn());
            setOk(done);
            setAdding(false);
            setForm(EMPTY);
        }
        catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
        finally { setBusy(false); }
    };

    const live = (rows || []).filter((r) => r.is_active);

    return (<Card title="Allowed shortage" subtitle="How short a delivery can be before we chase the supplier.">
      <div className="p-5 pt-2">
        <p className="mb-4 text-[15px] text-ink-600">
          The missing units are still recorded and are never added to stock. The most specific setting wins:
          product, then category, then everything.
        </p>
        {ok && <p className="mb-3 rounded-[20px] bg-emerald-50 p-4 text-[15px] text-emerald-700">{ok}</p>}
        {error && <p className="mb-3 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">{error}</p>}

        <LoadState loading={rows === null} empty={rows !== null && live.length === 0}
          emptyTitle="No tolerance set" emptyText="Every shortage is followed up until you add one.">
          <ul className="mb-4 grid gap-2">
            {live.map((r) => (
              <li key={r.tolerance_id} className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-ink-50 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-bold text-ink-900">
                    {r.scope === "global" ? "Everything" : r.scope === "category" ? `Category: ${r.scope_value}` : `Product #${r.scope_value}`}
                  </span>
                  {r.note && <span className="block text-sm text-ink-500">{r.note}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums text-ink-900">
                    {r.tolerance_type === "percentage" ? `${r.tolerance_value}%` : `${r.tolerance_value} unit(s)`}</span>
                  {r.scope !== "global" && (
                    <Button disabled={busy} onClick={() => run(() => removeTolerance(r.tolerance_id, "Owner"), "Removed.")}>
                      <Trash2 className="h-4 w-4"/></Button>)}
                </span>
              </li>))}
          </ul>
        </LoadState>

        {!adding && <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4"/> Add or change one</Button>}

        {adding && (<div className="rounded-[20px] bg-ink-50 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Applies to">
              <select className={inputClass} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                {SCOPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            </Field>
            {form.scope !== "global" && (
              <Field label={form.scope === "category" ? "Category name" : "Product id"} required>
                <input className={inputClass} value={form.scope_value} onChange={(e) => setForm({ ...form, scope_value: e.target.value })}/>
              </Field>)}
            <Field label="Measured in">
              <select className={inputClass} value={form.tolerance_type} onChange={(e) => setForm({ ...form, tolerance_type: e.target.value })}>
                <option value="quantity">Units</option><option value="percentage">Percent of the order</option></select>
            </Field>
            <Field label="Allowed">
              <input className={inputClass} type="number" min="0" value={form.tolerance_value}
                onChange={(e) => setForm({ ...form, tolerance_value: e.target.value })}/>
            </Field>
          </div>
          <p className="mb-3 text-sm text-ink-500">Use 0 for expensive, perishable or exact-quantity goods, so every shortage is followed up.</p>
          <div className="flex gap-2">
            <Button variant="primary" disabled={busy || (form.scope !== "global" && !form.scope_value.trim())}
              onClick={() => run(() => saveTolerance({ ...form, tolerance_value: Number(form.tolerance_value) || 0, updated_by: "Owner" }),
                  "Saved. It applies to new checks from now on.")}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4"/>} Save</Button>
            <Button onClick={() => { setAdding(false); setForm(EMPTY); }}>Cancel</Button>
          </div>
        </div>)}
      </div>
    </Card>);
}