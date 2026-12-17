import procurementApi from '../api/procurementApi';
import { useApi } from './useApi';

/** Read-only, paginated supplier list from GET /api/procurement/suppliers. */
export function useSuppliers({ page = 1, perPage = 25, search = '', group = '', enabled = true } = {}) {
  const { data, ...state } = useApi(
    opts => procurementApi.listSuppliers({ page, per_page: perPage, search: search.trim() || undefined, group: group || undefined }, opts),
    [page, perPage, search, group],
    { enabled },
  );
  return { ...state, rows: data?.data ?? [], meta: data?.meta ?? null };
}

export default useSuppliers;
