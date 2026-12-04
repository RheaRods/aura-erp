import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Radar, RefreshCw } from 'lucide-react';
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import procurementApi from '@/modules/procurement/api/procurementApi';
import { useLocked } from '@/modules/procurement/api/accessCode';
import AccessCodeForm from '@/modules/procurement/components/AccessCodeForm';
import { Button, ErrorNote, EmptyBlock, Notice, StatusBadge } from '@/modules/procurement/components/ui';
import DiscoveryPanel from '../components/DiscoveryPanel';
import { navigateTo } from '../navigation';

const nameOf = r => r.product?.product_name || r.product_name || r.title || 'Request';
const unitOf = r => r.product?.unit_of_measure || r.unit_of_measure || '';

/**
 * "Find new suppliers": pick a request that is waiting for suppliers, search the web for
 * vendors, and review what was found. Only a manager or admin can approve a vendor, and
 * nothing becomes a supplier before that click.
 */
export default function DiscoveryPage() {
  const { profile } = useCurrentUser();
  const canReview = ['manager', 'admin'].includes(profile?.role);
  const locked = useLocked();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState(null);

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

  const open = rows.find(r => r.id === openId);

  return (
    <div className="procurement -mx-2 md:-mx-4 -my-1 md:-my-4 rounded-[32px] bg-[#f1f0fb] p-3 sm:p-5 md:p-6">
      {locked ? <AccessCodeForm /> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div className="flex items-start gap-3">
              <span className="grid place-items-center w-11 h-11 flex-shrink-0 rounded-2xl bg-white text-iris-600"><Radar className="w-5 h-5" /></span>
              <div>
                <h1 className="text-2xl font-bold text-ink-900">Find new suppliers</h1>
                <p className="text-sm text-ink-600">Search the web for vendors of an item you can't get yet. You decide who is added.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => load()} aria-label="Reload requests" title="Reload" className="w-11 h-11 !p-0"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></Button>
              <Button onClick={() => navigateTo('procurement')}><ArrowLeft className="w-4 h-4" /> Back to Procurement</Button>
            </div>
          </div>

          {!canReview && <div className="mb-4"><Notice>You can search and read what was found. Only a manager or an admin can add a vendor as a supplier.</Notice></div>}
          {error && <ErrorNote>Couldn't load the requests: {error}</ErrorNote>}

          <div className="grid grid-cols-1 xl:grid-cols-[22rem_minmax(0,1fr)] gap-4 items-start">
            <section aria-label="Requests waiting for suppliers">
              <h2 className="px-2 pb-2 text-lg font-bold text-ink-900">Waiting for suppliers</h2>
              {!loading && !error && rows.length === 0 ? (
                <div className="rounded-[26px] bg-white"><EmptyBlock title="Nothing is waiting" text="Requests that still need suppliers appear here." /></div>
              ) : (
                <ul className="space-y-2">
                  {rows.map(r => (
                    <li key={r.id}>
                      <button
                        type="button"
                        aria-pressed={r.id === openId}
                        onClick={() => setOpenId(r.id)}
                        className={`w-full text-left rounded-[24px] bg-white p-4 border transition-colors ${r.id === openId ? 'border-iris-400' : 'border-transparent hover:border-iris-300'}`}
                      >
                        <span className="block text-[17px] leading-snug font-bold text-ink-900">{nameOf(r)}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-500">
                          {r.quantity != null && <span>{r.quantity} {unitOf(r)}</span>}
                          {r.priority && <StatusBadge tone={['urgent', 'high'].includes(r.priority) ? 'amber' : 'slate'} label={r.priority} />}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-label="Vendor search" className="min-w-0">
              {open ? (
                <>
                  <h2 className="px-2 pb-2 text-lg font-bold text-ink-900">Vendors for {nameOf(open)}</h2>
                  <DiscoveryPanel key={open.id} requestId={open.id} canReview={canReview} />
                </>
              ) : (
                <div className="rounded-[26px] bg-white"><EmptyBlock title="Pick a request" text="Choose one on the left to search for vendors." /></div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
