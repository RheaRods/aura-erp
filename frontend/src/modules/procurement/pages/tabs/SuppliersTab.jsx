import React, { useEffect, useState } from 'react';
import { Building2, Search, ChevronLeft, ChevronRight, RefreshCw, Check, CloudOff } from 'lucide-react';
import useSuppliers from '../../hooks/useSuppliers';
import EmptyTab from '../../components/EmptyTab';
import SupplierDrawer from '../../components/SupplierDrawer';

const PER_PAGE = 25;
const SOURCE_STYLES = {
  existing: 'bg-slate-100 text-slate-700',
  discovered: 'bg-sky-50 text-sky-700',
};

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
    <div className="bg-white border border-slate-200 rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Suppliers</h2>
          <p className="text-xs text-slate-500">Read-only, from the shared suppliers list.</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="relative">
            <span className="sr-only">Search suppliers</span>
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              placeholder="Search name or city"
              className="pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
          <button
            type="button"
            onClick={reload}
            className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800"
            title="Reload"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {offline ? (
        <div className="p-4">
          <EmptyTab
            icon={CloudOff}
            title="Supplier data isn't available here yet"
            description="This list comes from the procurement backend, which isn't connected to this site yet. It shows live suppliers when the app runs with the backend."
          />
        </div>
      ) : error ? (
        <div className="m-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-3">
          Couldn't load suppliers: {error}
        </div>
      ) : !loading && rows.length === 0 ? (
        <div className="p-4">
          <EmptyTab
            icon={Building2}
            title={search ? 'No suppliers match your search' : 'No suppliers yet'}
            description={
              search
                ? 'Try a different name or city.'
                : 'The shared suppliers list is empty. Distributors appear here once they are added in the Vendor Discovery module.'
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">City</th>
                <th className="px-4 py-2.5 font-medium text-right">Rating</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium">Previous supplier</th>
              </tr>
            </thead>
            <tbody className={loading ? 'opacity-50' : ''}>
              {rows.map(s => (
                <tr
                  key={s.supplier_id}
                  onClick={() => setOpenId(s.supplier_id)}
                  className="border-b border-slate-100 last:border-0 cursor-pointer hover:bg-slate-50"
                >
                  <td className="px-4 py-2.5 font-medium text-slate-900">{s.name}</td>
                  <td className="px-4 py-2.5 text-slate-600">{s.city || '—'}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                    {s.rating == null ? '—' : Number(s.rating).toFixed(1)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full capitalize ${SOURCE_STYLES[s.source] || 'bg-slate-100 text-slate-700'}`}>
                      {s.source}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {s.is_previous_supplier ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <Check className="w-4 h-4" /> Yes
                      </span>
                    ) : (
                      'No'
                    )}
                  </td>
                </tr>
              ))}
              {loading && rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">Loading suppliers…</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-200 text-xs text-slate-500">
          <span>
            {total} supplier{total === 1 ? '' : 's'} · page {meta.current_page} of {lastPage}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage(p => p - 1)}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= lastPage || loading}
              onClick={() => setPage(p => p + 1)}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      <SupplierDrawer supplierId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
