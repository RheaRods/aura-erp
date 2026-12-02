import procurementApi from '../api/procurementApi';
import { useApi } from './useApi';

/** Read-only, paginated supplier list from GET /api/procurement/suppliers. */
export function useSuppliers({ page = 1, perPage = 25, search = '' } = {}) {
  const { data, ...state } = useApi(
    opts => procurementApi.listSuppliers({ page, per_page: perPage, search: search.trim() || undefined }, opts),
    [page, perPage, search],
  );
  return { ...state, rows: data?.data ?? [], meta: data?.meta ?? null };
}

export default useSuppliers;
