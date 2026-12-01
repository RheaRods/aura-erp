import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Load data from procurementApi. `fetcher` receives { signal }.
 * Re-runs when `deps` change; reload() re-runs on demand.
 */
export function useApi(fetcher, deps = [], { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, loading: enabled, error: null, offline: false });
  const [key, setKey] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setState({ data: null, loading: false, error: null, offline: false });
      return undefined;
    }
    const controller = new AbortController();
    setState(s => ({ ...s, loading: true, error: null }));
    fetcherRef
      .current({ signal: controller.signal })
      .then(data => setState({ data, loading: false, error: null, offline: false }))
      .catch(err => {
        if (err.name === 'AbortError') return;
        setState({ data: null, loading: false, error: err.message, offline: Boolean(err.isOffline) });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key, enabled]);

  const reload = useCallback(() => setKey(k => k + 1), []);
  return { ...state, reload };
}

/**
 * Submit a write. run(...args) resolves to the result, or to undefined if it
 * failed (error + fieldErrors are set from Laravel's 422 response).
 */
export function useMutation(action) {
  const [state, setState] = useState({ busy: false, error: null, fieldErrors: {} });

  const run = useCallback(
    async (...args) => {
      setState({ busy: true, error: null, fieldErrors: {} });
      try {
        const result = await action(...args);
        setState({ busy: false, error: null, fieldErrors: {} });
        return result;
      } catch (err) {
        const fieldErrors = err?.data?.errors ?? {};
        setState({ busy: false, error: err.message, fieldErrors });
        return undefined;
      }
    },
    [action],
  );

  const reset = useCallback(() => setState({ busy: false, error: null, fieldErrors: {} }), []);
  return { ...state, run, reset };
}
