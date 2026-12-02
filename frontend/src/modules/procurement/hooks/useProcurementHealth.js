import { useCallback, useEffect, useState } from 'react';
import procurementApi from '../api/procurementApi';

/**
 * Polls GET /api/procurement/health.
 * status: 'loading' | 'ok' | 'error' (backend unreachable)
 * data:   { db: { ok }, agents: { ok, fake, model }, mode: 'ai' | 'manual' }
 */
export function useProcurementHealth({ intervalMs = 60000 } = {}) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  const check = useCallback(async signal => {
    try {
      const data = await procurementApi.health({ signal });
      setState({ status: 'ok', data, error: null });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setState({ status: 'error', data: null, error: err.message });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // After the open tab has asked for its data: the dev backend answers one request at a time.
    const first = setTimeout(() => check(controller.signal), 0);
    const id = setInterval(() => check(controller.signal), intervalMs);
    return () => {
      controller.abort();
      clearTimeout(first);
      clearInterval(id);
    };
  }, [check, intervalMs]);

  return { ...state, refresh: () => check() };
}

export default useProcurementHealth;
