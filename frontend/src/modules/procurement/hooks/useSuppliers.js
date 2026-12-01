import { useEffect, useState } from 'react';
import procurementApi from '../api/procurementApi';

/** Read-only, paginated supplier list from GET /api/procurement/suppliers. */
export function useSuppliers({ page = 1, perPage = 25, search = '' } = {}) {
  // error: message string; offline: true when no backend is configured/reachable
  const [state, setState] = useState({ loading: true, error: null, offline: false, rows: [], meta: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState(s => ({ ...s, loading: true, error: null, offline: false }));

    procurementApi
      .listSuppliers({ page, per_page: perPage, search: search.trim() || undefined }, { signal: controller.signal })
      .then(res => setState({ loading: false, error: null, offline: false, rows: res?.data ?? [], meta: res?.meta ?? null }))
      .catch(err => {
        if (err.name === 'AbortError') return;
        setState({ loading: false, error: err.message, offline: Boolean(err.isOffline), rows: [], meta: null });
      });

    return () => controller.abort();
  }, [page, perPage, search, reloadKey]);

  return { ...state, reload: () => setReloadKey(k => k + 1) };
}

export default useSuppliers;
