import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, PackageCheck, PlugZap, XCircle } from 'lucide-react';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import { Card, EmptyBlock, Notice, StatusBadge } from '@/modules/procurement/components/ui';
import { Board, FilterPills, Split, StatCard, StatRow } from '@/modules/procurement/components/board';
import { inr, inrWhole } from '@/modules/procurement/utils/format';
import customerOrdersApi, { USING_SAMPLE } from '../api/customerOrdersApi';
import { useLoad } from '../hooks/useLoad';
import { FILTERS, FULFILMENT, itemsText, placedText, statusLabel, statusTone, waitedText } from '../utils/orderText';
import OrderPanel from './OrderPanel';
import OrderDrawer from './OrderDrawer';
import DecisionDrawer from './DecisionDrawer';

const REFRESH_MS = 30000; // new orders arrive while the tab is open
const plural = (n) => (Number(n) === 1 ? 'order' : 'orders');

/**
 * Orders tab of Sales & POS: customer orders from the phone app, waiting for a
 * manager. Nothing is confirmed until a manager approves it here.
 * Managers and admins approve or reject; staff can look but not decide.
 * The Sales page gives the title and the tab bar; this is the tab's body.
 */
export default function OrdersTab() {
  const { hasRole } = useCurrentUser();
  const canDecide = hasRole('admin', 'manager');

  const [status, setStatus] = useState('ordered');
  const [openId, setOpenId] = useState(null);
  const [decision, setDecision] = useState(null); // { mode, order }
  const [saved, setSaved] = useState('');

  const list = useLoad((opts) => customerOrdersApi.list({ status: status || undefined }, opts), [status], { every: REFRESH_MS });
  const rows = list.data?.data ?? [];
  const counts = list.data?.counts ?? {};
  const summary = list.data?.summary ?? {};
  const ready = Boolean(list.data);
  const waiting = counts.ordered ?? 0;
  const overdue = summary.overdue ?? rows.filter((r) => r.is_overdue).length;
  const all = Object.values(counts).reduce((s, n) => s + n, 0);

  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => setSaved(''), 6000);
    return () => clearTimeout(t);
  }, [saved]);

  const decide = useCallback((mode, order) => {
    setOpenId(null);
    setDecision({ mode, order });
  }, []);
  const done = (message) => {
    setDecision(null);
    setSaved(message);
    list.reload();
  };

  if (list.notSetUp || list.offline) {
    return (
      <Card>
        <EmptyBlock
          icon={PlugZap}
          title={list.notSetUp ? 'Customer ordering isn’t switched on yet' : 'Can’t reach the orders'}
          text={
            list.notSetUp
              ? 'The order tables are waiting for the database owner. Orders from the phone app will show here once they are added.'
              : 'The backend isn’t answering. Check that it is running, then reload the page.'
          }
        />
      </Card>
    );
  }

  return (
    <>
      {USING_SAMPLE && (
        <div className="mb-4"><Notice>Sample orders, not real ones. They show how this tab works until the order backend is ready.</Notice></div>
      )}
      {saved && <div className="mb-4" role="status"><Notice tone="green">{saved}</Notice></div>}

      <StatRow>
        <StatCard
          label="Waiting for you"
          icon={Clock3}
          tone="amber"
          value={ready ? waiting : '–'}
          unit={plural(waiting)}
          note={!ready ? '' : overdue ? `${overdue} waiting over an hour` : waiting ? 'None waiting long' : 'Nothing to approve'}
        >
          <Split
            parts={[
              { label: 'Over an hour', value: overdue, className: 'bg-gradient-to-r from-[#f2b35d] to-[#e9973c]' },
              { label: 'Under an hour', value: Math.max(0, waiting - overdue), className: 'bg-iris-300' },
            ]}
          />
        </StatCard>
        <StatCard label="Approved today" icon={CheckCircle2} tone="green" value={ready ? summary.approved_today ?? 0 : '–'} unit={plural(summary.approved_today)} note="Confirmed to the customer" />
        <StatCard label="Rejected today" icon={XCircle} tone="red" value={ready ? summary.rejected_today ?? 0 : '–'} unit={plural(summary.rejected_today)} note="The customer saw why" />
        <StatCard label="Stock kept aside" icon={PackageCheck} value={ready ? inrWhole(summary.value_on_hold ?? 0) : '–'} note="Held for open orders, not sold yet" />
      </StatRow>

      <Board
        title={status === 'ordered' ? 'Waiting for approval' : 'Customer orders'}
        filters={
          <FilterPills
            label="Filter by status"
            value={status}
            onChange={setStatus}
            options={FILTERS.map((f) => ({ ...f, count: ready ? (f.value ? counts[f.value] ?? 0 : all) : undefined }))}
          />
        }
        list={{ loading: list.loading, error: list.error, offline: false }}
        rows={rows}
        rowKey={(r) => r.order_id}
        onOpen={(r) => setOpenId(r.order_id)}
        emptyTitle={status === 'ordered' ? 'Nothing waiting' : 'No orders here'}
        emptyText={status === 'ordered' ? 'New orders from the phone app show up here for you to approve.' : 'Pick another filter to see more.'}
        row={(r) => ({
          name: r.contact_name || 'Customer',
          sub: `#${r.order_id} · ${itemsText(r.item_count)} · ${FULFILMENT[r.fulfilment_type]} · ${placedText(r.created_at)}`,
          value: inr(r.total_amount),
          badge:
            r.status === 'ordered' && r.waited_minutes != null ? (
              <StatusBadge dark tone={r.is_overdue ? 'amber' : 'violet'} label={`Waiting ${waitedText(r.waited_minutes)}`} />
            ) : (
              <StatusBadge dark tone={statusTone(r.status)} label={statusLabel(r)} />
            ),
        })}
        detail={(r) => <OrderPanel row={r} canDecide={canDecide} onDecide={decide} onOpen={(o) => setOpenId(o.order_id)} />}
      />

      <OrderDrawer orderId={openId} onClose={() => setOpenId(null)} canDecide={canDecide} onDecide={decide} />
      <DecisionDrawer
        mode={decision?.mode}
        order={decision?.order}
        onClose={() => setDecision(null)}
        onDone={done}
        onChanged={list.reload}
      />
    </>
  );
}
