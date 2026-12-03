import React from 'react';
import procurementApi from '../api/procurementApi';
import { useApi } from '../hooks/useApi';
import { Drawer, DetailList, Section, StatusBadge, ErrorNote } from './ui';
import { date, inr, num } from '../utils/format';

/** Read-only supplier detail: contact, what they sell, and their delivery history. */
export default function SupplierDrawer({ supplierId, onClose }) {
  const open = supplierId != null;
  const d = useApi(opts => procurementApi.getSupplier(supplierId, opts), [supplierId], { enabled: open });
  const s = d.data?.supplier;
  const sum = d.data?.summary;
  const history = d.data?.history ?? [];
  const products = d.data?.products ?? [];

  return (
    <Drawer open={open} onClose={onClose} width="max-w-2xl" title={s?.name || 'Supplier'} subtitle={s && <span className="inline-flex gap-1.5"><StatusBadge tone="slate" label={s.source} />{s.is_previous_supplier && <StatusBadge tone="green" label="previous supplier" />}</span>}>
      {d.error && <ErrorNote>{d.error}</ErrorNote>}
      {d.loading && !s && <p className="text-sm text-slate-600">Loading…</p>}
      {s && (
        <>
          <Section title="Contact">
            <DetailList items={[['City', s.city], ['Address', s.address], ['Phone', s.phone], ['Email', s.email], ['Website', s.website], ['Rating', s.rating != null ? Number(s.rating).toFixed(1) : '—']]} />
          </Section>

          <Section title="Track record">
            {sum.deliveries === 0 ? (
              <p className="text-sm text-slate-600">No deliveries recorded yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <Stat label="Deliveries" value={sum.deliveries} />
                <Stat label="On time" value={`${sum.on_time_pct}%`} tone={sum.on_time_pct >= 80 ? 'good' : 'bad'} />
                <Stat label="Quality issues" value={`${sum.quality_issue_pct}%`} tone={sum.quality_issue_pct <= 10 ? 'good' : 'bad'} />
                <Stat label="Avg delay" value={`${sum.avg_delay_days} d`} tone={sum.avg_delay_days <= 0 ? 'good' : 'bad'} />
              </div>
            )}
          </Section>

          <Section title={`Sells (${products.length})`}>
            {products.length === 0 ? <p className="text-sm text-slate-600">No products listed.</p> : (
              <ul className="space-y-1 text-sm">
                {products.map(p => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span>{p.product?.product_name || p.product_name_raw}</span>
                    <span className="tabular-nums text-slate-700">{inr(p.quoted_price)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Order history">
            {history.length === 0 ? <p className="text-sm text-slate-600">No orders yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-slate-600 border-b border-slate-900">
                    <th className="py-1.5">Ordered</th><th className="py-1.5">Product</th><th className="py-1.5 text-right">Qty</th><th className="py-1.5 text-right">Price</th><th className="py-1.5 pl-4">Delivered</th><th className="py-1.5">Result</th>
                  </tr></thead>
                  <tbody>
                    {history.map(h => (
                      <tr key={h.history_id} className="border-b border-slate-300">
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
  const color = tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-700' : 'text-slate-900';
  return (
    <div className="border border-slate-900 py-2">
      <div className={`text-lg font-semibold ${color}`}>{value}</div>
      <div className="text-xs text-slate-600">{label}</div>
    </div>
  );
}
