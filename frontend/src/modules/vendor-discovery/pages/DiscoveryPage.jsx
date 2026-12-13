import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Clock, Flame, ListChecks, Plus, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import procurementApi from '@/modules/procurement/api/procurementApi';
import { useLocked } from '@/modules/procurement/api/accessCode';
import AccessCodeForm from '@/modules/procurement/components/AccessCodeForm';
import { Button, Drawer, Notice, StatusBadge } from '@/modules/procurement/components/ui';
import { Bars, Board, FilterPills, Journey, PageHead, PanelButton, PanelFoot, PanelHead, StatCard, StatRow, Tiles } from '@/modules/procurement/components/board';
import CreateRequestDrawer from '@/modules/procurement/components/CreateRequestDrawer';
import DiscoveryPanel from '../components/DiscoveryPanel';
import { navigateTo } from '../navigation';

const nameOf = r => r.product?.product_name || r.product_name || r.title || 'Request';
const unitOf = r => r.product?.unit_of_measure || r.unit_of_measure || '';
const typeOf = r => (r.request_type === 'new_item' ? 'New item' : 'Restock');
const qtyOf = r => (r.quantity != null ? `${r.quantity} ${unitOf(r)}`.trim() : 'Quantity not set');
const STEPS = ['Request', 'Find vendors', 'Review', 'Supplier added'];
const PRIORITIES = ['urgent', 'high', 'medium', 'low'];
const SHORT = { urgent: 'Urg', high: 'High', medium: 'Med', low: 'Low' };

/**
 * "Find new suppliers": pick a request that is waiting for suppliers, search the web for
 * vendors, and review what was found. Only a manager can approve a vendor, and
 * nothing becomes a supplier before that click.
 */
export default function DiscoveryPage() {
  const { profile } = useCurrentUser();
  const canReview = ['manager', 'admin'].includes(profile?.role);
  const locked = useLocked();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [priority, setPriority] = useState('');
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async signal => {
    setLoading(true);
    try {
      const res = await procurementApi.listRequests({ status: 'pending', per_page: 50 }, { signal });
      if (signal?.aborted) return;
      setRows(res.data ?? []);
      setError(null);
    } catch (e) {
      if (!signal?.aborted) setError(e.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (!locked) load(controller.signal);
    return () => controller.abort();
  }, [load, locked]);

  if (locked) return <div className="procurement"><AccessCodeForm /></div>;

  const count = p => rows.filter(r => !p || r.priority === p).length;
  const shown = rows.filter(r => !priority || r.priority === priority);
  const open = rows.find(r => r.id === openId);

  return (
    <div className="procurement">
      <PageHead
        title="Find new suppliers"
        subtitle="Search for vendors near the shop first, then wider if you need to. You decide who is added."
        actions={
          <>
            <Button onClick={() => load()} aria-label="Reload requests" title="Reload" className="w-11 h-11 !p-0"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></Button>
            <Button className="px-5 py-3" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> Search for another item</Button>
            <Button variant="primary" className="px-5 py-3" onClick={() => navigateTo('procurement')}><ArrowLeft className="w-4 h-4" /> Back to Procurement</Button>
          </>
        }
      />

      {!canReview && <div className="mb-5"><Notice>You can search and read what was found. Only a manager can add a vendor as a supplier.</Notice></div>}

      <StatRow>
        <StatCard label="Waiting for suppliers" icon={Clock} value={rows.length} unit={rows.length === 1 ? 'request' : 'requests'} note="Items you can't get yet">
          <Bars items={PRIORITIES.map(p => ({ label: SHORT[p], title: `${count(p)} ${p}`, value: count(p) }))} />
        </StatCard>
        <StatCard label="Urgent" icon={Flame} tone="red" value={count('urgent')} unit={count('urgent') === 1 ? 'request' : 'requests'} note={count('urgent') ? 'Look at these first' : 'Nothing is pressing'} />
        <StatCard label="High" icon={TriangleAlert} tone="amber" value={count('high')} unit={count('high') === 1 ? 'request' : 'requests'} note="Soon, after the urgent ones" />
        <StatCard label="Medium or low" icon={ListChecks} tone="green" value={count('medium') + count('low')} unit="requests" note="Can wait a little" />
      </StatRow>

      <Board
        title="Requests waiting for suppliers"
        filters={
          <FilterPills
            label="Filter by priority"
            value={priority}
            onChange={setPriority}
            options={[{ value: '', label: 'All', count: rows.length }, ...PRIORITIES.map(p => ({ value: p, label: p, count: count(p) }))]}
          />
        }
        list={{ loading, error: error ? `Couldn't load the requests: ${error}` : null, offline: false }}
        rows={shown}
        rowKey={r => r.id}
        onOpen={r => setOpenId(r.id)}
        emptyTitle="Nothing is waiting"
        emptyText="Requests that still need suppliers appear here. To search for any other item, use the Search for another item button."
        row={r => ({
          name: nameOf(r),
          sub: `${typeOf(r)} · ${qtyOf(r)}`,
          value: '',
          badge: r.priority ? <StatusBadge dark status={r.priority} /> : null,
        })}
        detail={r => (
          <>
            <PanelHead over={<span className="font-semibold">Waiting for suppliers</span>} badges={r.priority ? <StatusBadge dark status={r.priority} /> : null} title={nameOf(r)} />
            <Tiles items={[['Type', typeOf(r)], ['Quantity', r.quantity != null ? `${r.quantity} ${unitOf(r)}`.trim() : 'Not set'], ['Priority', r.priority || 'Not set']]} />
            <Journey steps={STEPS} at={1} />
            <PanelFoot text="Next: search for vendors near the shop, then review the ones it finds.">
              <PanelButton onClick={() => setOpenId(r.id)}>Find vendors</PanelButton>
            </PanelFoot>
          </>
        )}
      />

      <CreateRequestDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={async created => {
          setCreating(false);
          await load();
          setOpenId(created.request.id);
        }}
      />

      <Drawer open={Boolean(open)} title={open ? `Vendors for ${nameOf(open)}` : ''} subtitle="Suggestions from the web. You decide who is added." width="max-w-2xl" onClose={() => setOpenId(null)}>
        {open && <DiscoveryPanel key={open.id} requestId={open.id} canReview={canReview} />}
      </Drawer>
    </div>
  );
}
