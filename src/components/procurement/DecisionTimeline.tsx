import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import type { AIAuditEntry } from '@/lib/procurement/aiTypes';
import { fetchAITimeline } from '@/lib/procurement/aiQueries';
import { formatDateTime } from '@/lib/procurement/format';
import { CC, glass } from './ccTheme';

interface Props {
  requestId: string;
  refreshKey: number;
}

function describe(entry: AIAuditEntry): string {
  if (entry.action === 'AI_EVALUATION_RUN' && entry.new_values) {
    const vendor = entry.new_values.top_vendor;
    const score = Number(entry.new_values.top_score);
    if (vendor) {
      return `Evaluated vendors. Top pick: ${String(vendor)}${
        Number.isNaN(score) ? '' : ` (${Math.round(score * 100)}%)`
      }`;
    }
  }
  // Fallback: "AI_SOMETHING_HAPPENED" -> "Something happened"
  const words = entry.action.replace(/^AI_/, '').toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default function DecisionTimeline({ requestId, refreshKey }: Props) {
  const [entries, setEntries] = useState<AIAuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!requestId) {
      setEntries([]);
      return;
    }
    setLoading(true);
    setError(null);
    fetchAITimeline(requestId)
      .then(data => {
        // The query returns newest first; show oldest to newest, like a log.
        if (!cancelled) setEntries([...data].reverse());
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load timeline');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [requestId, refreshKey]);

  return (
    <section style={glass({ padding: 20 })}>
      <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
        <History size={15} color={CC.cyan} />
        AI decision timeline
      </div>
      <div style={{ fontSize: 11.5, color: CC.textLo, marginTop: 2 }}>
        Every AI action for this request is logged here.
      </div>

      {error && <p style={{ fontSize: 12, color: '#FF9E9E', marginTop: 12 }}>{error}</p>}

      {!requestId ? (
        <p style={{ fontSize: 12.5, color: CC.textMid, marginTop: 14 }}>Select a request to see its history.</p>
      ) : loading && entries.length === 0 ? (
        <p style={{ fontSize: 12, color: CC.textLo, marginTop: 14 }}>Loading...</p>
      ) : entries.length === 0 ? (
        <p style={{ fontSize: 12.5, color: CC.textMid, marginTop: 14 }}>
          No AI activity yet. Run an evaluation and it will be recorded here.
        </p>
      ) : (
        <div style={{ position: 'relative', paddingLeft: 22, marginTop: 16 }}>
          <div
            style={{
              position: 'absolute',
              left: 5,
              top: 4,
              bottom: 4,
              width: 1,
              background: 'linear-gradient(180deg, rgba(34,211,238,0.5), rgba(139,92,246,0.35), transparent)',
            }}
          />
          {entries.map((e, i) => {
            const last = i === entries.length - 1;
            return (
              <div key={e.id} style={{ position: 'relative', paddingBottom: last ? 0 : 16 }}>
                <span
                  style={{
                    position: 'absolute',
                    left: -22,
                    top: 3,
                    width: 9,
                    height: 9,
                    borderRadius: '50%',
                    background: last ? CC.violet : CC.bg,
                    border: `2px solid ${last ? CC.violet : CC.cyan}`,
                  }}
                />
                <div style={{ fontSize: 10.5, color: CC.textLo }}>{formatDateTime(e.created_at)}</div>
                <div style={{ fontSize: 12, marginTop: 2, color: last ? CC.textHi : CC.textMid, fontWeight: last ? 600 : 400 }}>
                  {describe(e)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
