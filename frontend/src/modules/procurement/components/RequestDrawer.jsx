import React from 'react';
import procurementApi from '../api/procurementApi';
import { useApi } from '../hooks/useApi';
import { Drawer, DetailList, Section, StatusBadge, ErrorNote, Notice, ItemStatus, SellingPrice } from './ui';
import { date, dateTime, inr, num } from '../utils/format';

/** Read-only detail of one request: facts, its top 3, its purchase orders and its history. */
export default function RequestDrawer({ requestId, onClose }) {
  const open = Boolean(requestId);
  const detail = useApi(opts => procurementApi.getRequest(requestId, opts), [requestId], { enabled: open });
  const history = useApi(opts => procurementApi.listAudit({ entity_id: requestId, per_page: 50 }, opts), [requestId], { enabled: open });

  const d = detail.data;
  const r = d?.request;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={r ? `${r.request_number} · ${r.product?.product_name || r.product_name}` : 'Request'}
      subtitle={r && <span className="inline-flex gap-1.5"><StatusBadge status={r.status} /><StatusBadge status={r.priority} /></span>}
    >
      {detail.error && <ErrorNote>{detail.error}</ErrorNote>}
      {detail.loading && !r && <p className="text-sm text-slate-400">Loading…</p>}
      {r && (
        <>
          {d.needs_rediscovery && (
            <Notice>All approved suppliers declined or timed out. Pick a new top 3 in <b>Vendor Ranking</b>; the suppliers that declined are excluded.</Notice>
          )}

          <Section title="Request">
            <DetailList
              items={[
                ['Product', r.product ? `${r.product.product_name} (${r.product.sku})` : r.product_name],
                ['Type', r.request_type === 'new_item' ? 'New item (never stocked)' : 'Reorder'],
                r.product && ['Selling price', <SellingPrice key="price" product={r.product} />],
                r.product?.status === 'inactive' && ['Item status', <ItemStatus key="status" product={r.product} />],
                r.request_type === 'new_item' && ['Category', r.category],
                r.request_type === 'new_item' && ['Brand', r.brand],
                ['Quantity', `${num(r.quantity)} ${r.product?.unit_of_measure || r.unit_of_measure || ''}`],
                (r.source_recommendation_id || r.source_opportunity_id) && ['Source', 'Forecasting'],
                ['Needed by', date(r.required_date)],
                ['Location', r.location],
                ['Reason', r.reason],
                ['Requested by', d.requested_by_name],
                ['Created', dateTime(r.created_at)],
                r.approved_at && ['Approved', `${dateTime(r.approved_at)}${d.approved_by_name ? ` by ${d.approved_by_name}` : ''}`],
                Number(r.total_estimate) > 0 && ['Approved amount', inr(r.total_estimate)],
              ]}
            />
          </Section>

          <Section title="Top 3 suppliers">
            {r.shortlist?.length ? (
              <ol className="space-y-1.5 text-sm">
                {r.shortlist.map(s => (
                  <li key={s.id} className="flex items-center justify-between gap-2">
                    <span><span className="text-slate-400 mr-1">#{s.rank}</span>{s.supplier?.name}</span>
                    <StatusBadge status={s.status} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-500">Not picked yet. Use the <b>Vendor Ranking</b> tab.</p>
            )}
          </Section>

          <Section title="Purchase orders">
            {r.purchase_orders?.length ? (
              <ul className="space-y-1.5 text-sm">
                {r.purchase_orders.map(po => (
                  <li key={po.id} className="flex items-center justify-between gap-2">
                    <span>{po.po_number} · {po.supplier?.name || '—'} · {inr(po.total_amount)}</span>
                    <StatusBadge status={po.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">A draft PO is created when the top 3 is approved.</p>
            )}
          </Section>

          <Section title="History">
            {(history.data?.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">{history.loading ? 'Loading…' : 'No history yet.'}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {history.data.data.map(a => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <span className="text-slate-700">{a.action.replace(/_/g, ' ').toLowerCase()}</span>
                    <span className="text-slate-400 whitespace-nowrap">{dateTime(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </Drawer>
  );
}
