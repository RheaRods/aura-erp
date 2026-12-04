import React, { useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useApi, useMutation } from '../hooks/useApi';
import { Button, Drawer, DetailList, Section, StatusBadge, ErrorNote } from './ui';
import SupplierFormDrawer from './SupplierFormDrawer';
import { date, inr, num } from '../utils/format';

/** One supplier: contact (edit, delete), what they sell, and their delivery history. */
export default function SupplierDrawer({ supplierId, onClose, onChanged, onOrderAgain }) {
  const [mode, setMode] = useState(null); // null | 'edit' | 'delete'
  useEffect(() => setMode(null), [supplierId]);
  const open = supplierId != null;
  const d = useApi(opts => procurementApi.getSupplier(supplierId, opts), [supplierId], { enabled: open });
  const s = d.data?.supplier;
  const sum = d.data?.summary;
  const usedIn = d.data?.used_in ?? [];
  const remove = useMutation(procurementApi.deleteSupplier);
  const ask = () => { remove.reset(); setMode('delete'); };
  const onDelete = async () => {
    if (await remove.run(supplierId)) { onClose(); onChanged(); }
  };
  const history = d.data?.history ?? [];
  const products = d.data?.products ?? [];
  // Each product once, as it was last bought (history is newest first).
  const bought = history.filter((h, i) => h.product && history.findIndex(x => x.product_id === h.product_id) === i);

  if (open && s && mode === 'edit') {
    return <SupplierFormDrawer open supplier={s} onClose={() => setMode(null)} onSaved={() => { setMode(null); d.reload(); onChanged(); }} />;
  }
  return (
    <Drawer open={open} onClose={onClose} width="max-w-2xl" title={s?.name || 'Supplier'} subtitle={s && <span className="inline-flex gap-1.5"><StatusBadge tone={s.source === 'discovered' ? 'violet' : 'slate'} label={s.source === 'discovered' ? 'Found by search' : 'Your supplier'} />{(s.is_previous_supplier || history.length > 0) && <StatusBadge tone="green" label="Ordered before" />}</span>}>
      {d.error && <ErrorNote>{d.error}</ErrorNote>}
      {d.loading && !s && <p className="text-sm text-ink-500">Loading…</p>}
      {s && (
        <>
          <Section title="Contact" action={<span className="flex gap-2"><Button onClick={() => setMode('edit')}><Pencil className="w-4 h-4" /> Edit</Button><Button variant="danger" onClick={ask}><Trash2 className="w-4 h-4" /> Delete</Button></span>}>
            {mode === 'delete' && (
              <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-4" role="alert">
                {usedIn.length > 0 ? (
                  <>
                    <p className="mb-3 text-ink-800"><b>{s.name}</b> can't be deleted, because it has {usedIn.slice(0, 2).join(' and ')}. Those must keep their supplier.</p>
                    <Button onClick={() => setMode(null)}>OK</Button>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-ink-800">Delete <b>{s.name}</b>? You can't undo this.</p>
                    {remove.error && <div className="mb-3"><ErrorNote>{remove.error}</ErrorNote></div>}
                    <div className="flex flex-wrap gap-2">
                      <Button variant="danger" busy={remove.busy} onClick={onDelete}>Yes, delete</Button>
                      <Button disabled={remove.busy} onClick={() => setMode(null)}>Keep</Button>
                    </div>
                  </>
                )}
              </div>
            )}
            <DetailList items={[['City', s.city], ['Address', s.address], ['Phone', s.phone], ['Email', s.email], ['Website', s.website], ['Rating', s.rating != null ? Number(s.rating).toFixed(1) : '—']]} />
          </Section>

          <Section title="Track record">
            {sum.deliveries === 0 ? (
              <p className="text-sm text-ink-500">No deliveries recorded yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <Stat label="Deliveries" value={sum.deliveries} />
                <Stat label="On time" value={`${sum.on_time_pct}%`} tone={sum.on_time_pct >= 80 ? 'good' : 'bad'} />
                <Stat label="Quality issues" value={`${sum.quality_issue_pct}%`} tone={sum.quality_issue_pct <= 10 ? 'good' : 'bad'} />
                <Stat label="Avg delay" value={`${sum.avg_delay_days} d`} tone={sum.avg_delay_days <= 0 ? 'good' : 'bad'} />
              </div>
            )}
          </Section>

          {onOrderAgain && bought.length > 0 && (
            <Section title="Order again">
              <ul className="space-y-3">
                {bought.map(h => (
                  <li key={h.product_id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink-900">{h.product.product_name}</span>
                      <span className="block text-sm text-ink-500">Last time: {num(h.quantity)} at {inr(h.unit_price)}, {date(h.order_date)}</span>
                    </span>
                    <Button
                      className="flex-shrink-0"
                      aria-label={`Order ${h.product.product_name} again`}
                      onClick={() => onOrderAgain({ product_id: h.product_id, product_name: h.product.product_name, quantity: Number(h.quantity) || '', supplier_name: s.name })}
                    >
                      Order again
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title={`Sells (${products.length})`}>
            {products.length === 0 ? <p className="text-sm text-ink-500">No products listed.</p> : (
              <ul className="space-y-1 text-sm">
                {products.map(p => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span>{p.product?.product_name || p.product_name_raw}</span>
                    <span className="tabular-nums text-ink-700">{inr(p.quoted_price)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Order history">
            {history.length === 0 ? <p className="text-sm text-ink-500">No orders yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-ink-500 border-b border-ink-200">
                    <th className="py-1.5">Ordered</th><th className="py-1.5">Product</th><th className="py-1.5 text-right">Qty</th><th className="py-1.5 text-right">Price</th><th className="py-1.5 pl-4">Delivered</th><th className="py-1.5">Result</th>
                  </tr></thead>
                  <tbody>
                    {history.map(h => (
                      <tr key={h.history_id} className="border-b border-ink-100">
                        <td className="py-1.5 whitespace-nowrap">{date(h.order_date)}</td>
                        <td className="py-1.5">{h.product?.product_name || `#${h.product_id}`}</td>
                        <td className="py-1.5 text-right tabular-nums">{num(h.quantity)}</td>
                        <td className="py-1.5 text-right tabular-nums">{inr(h.unit_price)}</td>
                        <td className="py-1.5 pl-4 pr-3 whitespace-nowrap">{date(h.actual_delivery_date)}</td>
                        <td className="py-1.5">
                          <span className="inline-flex gap-1 flex-wrap">
                            {h.on_time ? <StatusBadge tone="green" label="on time" /> : <StatusBadge tone="red" label={h.delay_days != null ? `${h.delay_days} d late` : 'late'} />}
                            {h.quality_issue && <StatusBadge tone="amber" label="quality issue" />}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </>
      )}
    </Drawer>
  );
}

function Stat({ label, value, tone }) {
  const color = tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-700' : 'text-ink-900';
  return (
    <div className="border border-ink-200 rounded-2xl py-2">
      <div className={`text-lg font-semibold ${color}`}>{value}</div>
      <div className="text-xs text-ink-500">{label}</div>
    </div>
  );
}
