import { useApi } from './useApi';

/**
 * A list with a status filter. `all` is always loaded, because the number cards
 * use it; if it holds every row, filtering needs no extra call.
 * fetcher(status, opts), where status '' means everything.
 */
export function useStatusList(fetcher, status) {
  const all = useApi(opts => fetcher('', opts), [], { live: true });
  const allRows = all.data?.data ?? [];
  const complete = Boolean(all.data) && (all.data.meta?.total ?? 0) <= allRows.length;
  const askServer = Boolean(status && all.data && !complete);
  const part = useApi(opts => fetcher(status, opts), [status], { enabled: askServer, live: true });

  const list = askServer ? part : all;
  const rows = askServer ? part.data?.data ?? [] : status ? allRows.filter(r => r.status === status) : allRows;
  return {
    list,
    rows,
    allRows,
    /** Said under a number that only covers the newest rows. */
    scope: complete || !all.data ? null : `in the latest ${allRows.length}`,
    count: s => (complete ? (s ? allRows.filter(r => r.status === s).length : allRows.length) : undefined),
    reload: () => {
      all.reload();
      if (askServer) part.reload();
    },
  };
}
