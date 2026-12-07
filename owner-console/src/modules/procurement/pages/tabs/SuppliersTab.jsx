import React, { useEffect, useState } from 'react';
import { Building2, Plus, Search, ChevronLeft, ChevronRight, RefreshCw, MapPin, Star, Handshake } from 'lucide-react';
import useSuppliers from '../../hooks/useSuppliers';
import { Button, LoadState, StatusBadge } from '../../components/ui';
import { Avatar, FilterPills, PageHead } from '../../components/board';
import DiscoverySoon from '../../components/DiscoverySoon';
import SupplierFormDrawer from '../../components/SupplierFormDrawer';
import SupplierDrawer from '../../components/SupplierDrawer';

const PER_PAGE = 24;
const GROUPS = [['', 'All', 'all'], ['own', 'Your suppliers', 'own'], ['discovered', 'Found by search', 'discovered'], ['ordered', 'Ordered before', 'ordered']];
const EMPTY = {
  '': ['No suppliers yet', 'Press "Add new supplier" to add the first one.'],
  own: ['No suppliers of your own yet', 'Suppliers you already work with appear here.'],
  discovered: ['Nothing found yet', 'New suppliers that the search finds are kept here, apart from yours.'],
  ordered: ['No orders yet', 'Suppliers you have bought from appear here, so you can order again.'],
};

/** The `suppliers` table (via Laravel). New ones can be typed in; tap one to edit or delete it. */
export default function SuppliersTab({ goTo }) {
  const [group, setGroup] = useState('');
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
  const [adding, setAdding] = useState(false);
  const { loading, error, offline, rows, meta, reload } = useSuppliers({ page, perPage: PER_PAGE, search, group });
  const total = meta?.total ?? 0;
  const lastPage = meta?.last_page ?? 1;

  return (
    <>
      <PageHead
        title="Suppliers"
        subtitle="Everyone the store can buy from. Tap one to see how well they deliver, or to order again."
        actions={
          <>
            <label className="relative">
              <span className="sr-only">Search suppliers</span>
              <Search className="w-4 h-4 text-ink-500 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Search name or city"
                className="w-64 pl-11 pr-4 py-3 text-sm rounded-full bg-white border border-transparent placeholder:text-ink-500 focus:outline-none focus:border-iris-500 focus:ring-4 focus:ring-iris-100"
              />
            </label>
            <Button onClick={reload} aria-label="Reload" title="Reload" className="w-11 h-11 !p-0"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></Button>
            <Button variant="primary" onClick={() => setAdding(true)} className="px-5 py-3"><Plus className="w-4 h-4" /> Add new supplier</Button>
          </>
        }
      />

      <div className="mb-3">
        <FilterPills
          label="Which suppliers"
          value={group}
          onChange={g => { setGroup(g); setPage(1); }}
          options={GROUPS.map(([value, label, key]) => ({ value, label, count: meta?.groups?.[key] }))}
        />
      </div>
      {group === 'discovered' && <div className="mb-3"><DiscoverySoon /></div>}

      <div className={rows.length ? '' : 'bg-white rounded-[26px]'}>
        <LoadState
          loading={loading}
          error={error && `Couldn't load suppliers: ${error}`}
          offline={offline}
          empty={rows.length === 0}
          emptyTitle={search ? 'No suppliers match your search' : EMPTY[group][0]}
          emptyText={search ? 'Try a different name or city.' : EMPTY[group][1]}
        >
          <ul className={`rise grid sm:grid-cols-2 xl:grid-cols-3 gap-3 ${loading ? 'opacity-50' : ''}`}>
            {rows.map(s => (
              <li key={s.supplier_id}>
                <button
                  type="button"
                  onClick={() => setOpenId(s.supplier_id)}
                  className="group w-full h-full flex flex-col text-left rounded-[26px] bg-white p-5 border border-transparent hover:border-iris-300 transition-colors"
                >
                  <span className="flex items-start gap-3">
                    <Avatar name={s.name} size="w-12 h-12 text-base" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[17px] leading-snug font-bold text-ink-900 group-hover:text-iris-700">{s.name}</span>
                      <span className="flex items-center gap-1 text-sm text-ink-500"><MapPin className="w-3.5 h-3.5" />{s.city || 'No city'}</span>
                    </span>
                    {s.rating != null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-900 tabular-nums" title="Rating out of 5">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />{Number(s.rating).toFixed(1)}
                      </span>
                    )}
                  </span>
                  <span className="mt-auto pt-4 flex flex-wrap items-center gap-2">
                    {s.ordered_before
                      ? <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800"><Handshake className="w-4 h-4" /> Ordered before</span>
                      : <span className="text-sm text-ink-500">Never ordered from</span>}
                    <span className="ml-auto"><StatusBadge tone={s.source === 'discovered' ? 'violet' : 'slate'} label={s.source === 'discovered' ? 'Found by search' : 'Your supplier'} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </LoadState>
      </div>

      {total > 0 && (
        <div className="flex items-center justify-between mt-4 px-2 text-sm text-ink-500">
          <span className="inline-flex items-center gap-2"><Building2 className="w-4 h-4" />{total} supplier{total === 1 ? '' : 's'} · page {meta.current_page} of {lastPage}</span>
          {lastPage > 1 && (
            <span className="flex gap-1.5">
              <Button disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)} aria-label="Previous page"><ChevronLeft className="w-4 h-4" /></Button>
              <Button disabled={page >= lastPage || loading} onClick={() => setPage(p => p + 1)} aria-label="Next page"><ChevronRight className="w-4 h-4" /></Button>
            </span>
          )}
        </div>
      )}
      <SupplierFormDrawer open={adding} onClose={() => setAdding(false)} onSaved={s => { setAdding(false); reload(); setOpenId(s.supplier_id); }} />
      <SupplierDrawer supplierId={openId} onClose={() => setOpenId(null)} onChanged={reload} onOrderAgain={p => goTo('requests', { orderAgain: p })} />
    </>
  );
}
