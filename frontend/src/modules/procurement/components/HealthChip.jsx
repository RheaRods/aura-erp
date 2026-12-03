import React from 'react';
import useProcurementHealth from '../hooks/useProcurementHealth';

const DOTS = { neutral: 'bg-slate-400', ok: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-rose-500' };

function describe({ status, data, error }) {
  if (status === 'loading') return { tone: 'neutral', text: 'Checking status…' };
  if (status === 'error') return { tone: 'bad', text: 'Backend offline', title: 'The procurement backend is not reachable from here.' };
  if (!data?.db?.ok) return { tone: 'bad', text: 'DB unreachable' };
  if (data?.agents?.ok && data.agents.fake) return { tone: 'warn', text: 'DB ok · AI demo mode', title: 'The AI gives canned demo answers (AGENTS_FAKE_LLM=true).' };
  if (data?.agents?.ok) return { tone: 'ok', text: 'DB ok · AI available' };
  return { tone: 'warn', text: 'DB ok · AI unavailable – manual mode' };
}

/** Small status chip for the Procurement header, fed by GET /api/procurement/health. */
export function HealthChip() {
  const health = useProcurementHealth();
  const { tone, text, title } = describe(health);

  return (
    <button
      type="button"
      onClick={health.refresh}
      title={title || 'Click to re-check'}
      aria-live="polite"
      className="lbl inline-flex items-center gap-2 text-xs px-2 py-1.5 border border-slate-900 bg-white hover:bg-yellow-300"
    >
      <span className={`w-2 h-2 ${DOTS[tone]}`} aria-hidden="true" />
      {text}
    </button>
  );
}

export default HealthChip;
