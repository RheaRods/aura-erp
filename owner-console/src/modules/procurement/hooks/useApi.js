import { useCallback, useEffect, useRef, useState } from 'react';

const REFRESH_MS = 60000; // was 20000: the backend answers one request at a time, so quiet refreshes must not crowd out page loads

const loaded = data => ({ data, loading: false, error: null, offline: false });
// Same data: keep the same object, so nothing on screen resets.
const merge = data => s =>
  !s.error && !s.loading && JSON.stringify(s.data) === JSON.stringify(data) ? s : loaded(data);

/**
 * Load data from procurementApi. `fetcher` receives { signal }.
 * Re-runs when `deps` change; reload() re-runs on demand.
 * Opened before? The last answer shows at once and is updated quietly.
 * live: also refresh quietly every 20 s and on coming back to the tab, so
 * changes made elsewhere (a supplier's click) show up. true, or data => bool.
 */
export function useApi(fetcher, deps = [], { enabled = true, live = false } = {}) {
  const [state, setState] = useState(() => {
    const last = enabled ? fetcher({ peek: true }) : undefined;
    return last !== undefined ? loaded(last) : { data: null, loading: enabled, error: null, offline: false };
  });
  const [key, setKey] = useState(0);
  const shownKey = useRef(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setState({ data: null, loading: false, error: null, offline: false });
      return undefined;
    }
    const controller = new AbortController();
    const reloading = shownKey.current !== key; // asked for by reload(): show that it is loading
    shownKey.current = key;
    const last = reloading ? undefined : fetcherRef.current({ peek: true });
    setState(last !== undefined ? merge(last) : s => ({ ...s, loading: true, error: null }));
    fetcherRef
      .current({ signal: controller.signal })
      .then(data => setState(merge(data)))
      .catch(err => {
        if (controller.signal.aborted) return;
        setState({ data: null, loading: false, error: err.message, offline: Boolean(err.isOffline) });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key, enabled]);

  const isLive = enabled && !state.loading && Boolean(typeof live === 'function' ? state.data && live(state.data) : live);
  useEffect(() => {
    if (!isLive) return undefined;
    const controller = new AbortController(); // a normal load cancels a quiet one
    let busy = false;
    const refresh = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const data = await fetcherRef.current({ signal: controller.signal });
        if (controller.signal.aborted) return;
        setState(merge(data));
      } catch {
        // Keep what is on screen; the next try may work.
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, key, isLive]);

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
  /** The field was changed, so its message no longer applies. */
  const clearField = useCallback(key => setState(s => (s.fieldErrors[key] ? { ...s, fieldErrors: { ...s.fieldErrors, [key]: undefined } } : s)), []);
  return { ...state, run, reset, clearField };
}
