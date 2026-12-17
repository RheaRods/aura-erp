import { useCallback, useEffect, useRef, useState } from 'react';
import { notSetUp } from '../api/customerOrdersApi';

/**
 * Load something from customerOrdersApi. fetcher gets { signal }.
 * Re-runs when deps change; reload() re-runs on demand.
 * every: also refresh quietly every N ms (new orders arrive while the tab is open).
 * State: { data, loading, error, offline, notSetUp }
 */
export function useLoad(fetcher, deps = [], { enabled = true, every = 0 } = {}) {
  const [state, setState] = useState({ data: null, loading: enabled, error: null, offline: false, notSetUp: false });
  const [key, setKey] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setState({ data: null, loading: false, error: null, offline: false, notSetUp: false });
      return undefined;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    fetcherRef
      .current({ signal: controller.signal })
      .then((data) => setState({ data, loading: false, error: null, offline: false, notSetUp: false }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({ data: null, loading: false, error: err.message, offline: Boolean(err.isOffline), notSetUp: notSetUp(err) });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key, enabled]);

  // quiet refresh: keeps what is on screen until the new answer arrives
  useEffect(() => {
    if (!enabled || !every) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetcherRef
        .current({})
        .then((data) => setState((s) => (s.error ? s : { ...s, data })))
        .catch(() => {});
    }, every);
    return () => clearInterval(timer);
  }, [enabled, every]);

  const reload = useCallback(() => setKey((k) => k + 1), []);
  return { ...state, reload };
}
