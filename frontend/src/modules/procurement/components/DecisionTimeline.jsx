import React from 'react';
import { Sparkles, Calculator, User } from 'lucide-react';
import procurementApi from '../api/procurementApi';
import { useApi } from '../hooks/useApi';
import { ErrorNote } from './ui';
import { dateTime } from '../utils/format';

const BY = {
  ai: { icon: Sparkles, style: 'bg-blue-600 text-white', label: 'AI' },
  code: { icon: Calculator, style: 'bg-white text-slate-900 border border-slate-900', label: 'Calculated' },
  person: { icon: User, style: 'bg-slate-900 text-white', label: 'Person' },
};

/** Who or what decided each step: code score → AI flags → AI pick → approval → PO → reply. */
export default function DecisionTimeline({ requestId }) {
  const timeline = useApi(opts => procurementApi.getTimeline(requestId, opts), [requestId]);
  const steps = timeline.data?.data ?? [];
  if (timeline.error) return <ErrorNote>{timeline.error}</ErrorNote>;
  if (!steps.length) return <p className="text-sm text-slate-600">{timeline.loading ? 'Loading…' : 'No steps yet.'}</p>;
  return (
    <ol className="space-y-3">
      {steps.map(s => {
        const { icon: Icon, style, label } = BY[s.by] || BY.person;
        return (
          <li key={s.id} className="flex gap-3 text-sm">
            <span className={`flex items-center justify-center w-6 h-6 flex-shrink-0 ${style}`} title={label}><Icon className="w-3.5 h-3.5" aria-label={label} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-3">
                <span className="font-medium text-slate-900">{s.title}</span>
                <span className="text-xs text-slate-600 whitespace-nowrap">{dateTime(s.at)}</span>
              </div>
              {s.detail && <p className="text-slate-600 break-words">{s.detail}</p>}
              <p className="text-xs text-slate-600">{s.actor}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
