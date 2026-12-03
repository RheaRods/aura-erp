import React, { useEffect, useState } from 'react';
import { Building2, Search, ChevronLeft, ChevronRight, RefreshCw, MapPin, Star, Handshake } from 'lucide-react';
import useSuppliers from '../../hooks/useSuppliers';
import { Button, LoadState, StatusBadge } from '../../components/ui';
import { Mark, PageHead } from '../../components/board';
import SupplierDrawer from '../../components/SupplierDrawer';

const PER_PAGE = 24;

/** Read-only list of distributors from the `suppliers` table (via Laravel). */
export default function SuppliersTab() {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Debounce typing so we don't send a request per keystroke.
  useEffect(() => {
    const id = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [searchInput]);

  const [openId, setOpenId] = useState(null);
  const { loading, error, offline, rows, meta, reload } = useSuppliers({ page, perPage: PER_PAGE, search });
  const total = meta?.total ?? 0;
  const lastPage = meta?.last_page ?? 1;

  return (
    <>
      <PageHead
        title="Suppliers"
        subtitle="Everyone the store can buy from. Tap one to see how well they deliver."
        actions={
          <>
            <label className="relative">
              <span className="sr-only">Search suppliers</span>
              <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Search name or city"
                className="w-64 pl-10 pr-3 py-2.5 text-sm bg-white border border-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <Button onClick={reload} aria-label="Reload" title="Reload" className="w-11 h-11 !p-0"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></Button>
          </>
        }
      />

      <div className="bg-white border border-slate-900">
        <LoadState
          loading={loading}
          error={error && `Couldn't load suppliers: ${error}`}
          offline={offline}
          empty={rows.length === 0}
          emptyTitle={search ? 'No suppliers match your search' : 'No suppliers yet'}
          emptyText={search ? 'Try a different name or city.' : 'The shared suppliers list is empty. Distributors appear here once they are added in the Vendor Discovery module.'}
        >
          <ul className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 -mr-px -mb-px ${loading ? 'opacity-50' : ''}`}>
            {rows.map(s => (
              <li key={s.supplier_id} className="border-r border-b border-slate-900">
                <button
                  type="button"
                  onClick={() => setOpenId(s.supplier_id)}
                  className="w-full h-full min-h-[11rem] flex flex-col text-left p-4 hover:bg-yellow-300 transition-colors -outline-offset-4"
                >
                  <span className="flex items-start gap-3">
                    <Mark name={s.name} />
                    <span className="flex-1 min-w-0">
                      <span className="disp block text-3xl">{s.name}</span>
                      <span className="flex items-center gap-1 mt-1 text-sm"><MapPin className="w-3.5 h-3.5" />{s.city || 'No city'}</span>
                    </span>
                    {s.rating != null && (
                      <span className="lbl inline-flex items-center gap-1 bg-slate-900 px-2 py-1 text-sm text-white tabular-nums" title="Rating out of 5">
                        <Star className="w-3.5 h-3.5 fill-yellow-300 text-yellow-300" />{Number(s.rating).toFixed(1)}
                      </span>
                    )}
                  </span>
                  <span className="mt-auto pt-4 flex flex-wrap items-center gap-2">
                    {s.is_previous_supplier
                      ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><Handshake className="w-4 h-4" /> Bought from before</span>
                      : <span className="text-sm">Never ordered from</span>}
                    <span className="ml-auto"><StatusBadge tone={s.source === 'discovered' ? 'violet' : 'slate'} label={s.source} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </LoadState>
      </div>

      {total > 0 && (
        <div className="flex items-center justify-between mt-4 px-2 text-sm text-slate-600">
          <span className="inline-flex items-center gap-2"><Building2 className="w-4 h-4" />{total} supplier{total === 1 ? '' : 's'} · page {meta.current_page} of {lastPage}</span>
          {lastPage > 1 && (
            <span className="flex gap-1.5">
              <Button disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)} aria-label="Previous page"><ChevronLeft className="w-4 h-4" /></Button>
              <Button disabled={page >= lastPage || loading} onClick={() => setPage(p => p + 1)} aria-label="Next page"><ChevronRight className="w-4 h-4" /></Button>
            </span>
          )}
        </div>
      )}
      <SupplierDrawer supplierId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
