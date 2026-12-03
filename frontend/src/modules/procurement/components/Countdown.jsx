import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { countdown, dateTime } from '../utils/format';

/**
 * Live countdown to a reply deadline (ticks every 30 s). Display only: the
 * backend scheduler acts on deadlines (procurement:check-replies).
 */
export default function Countdown({ deadline, compact = false, inherit = false }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const c = countdown(deadline, now);
  if (!c) return null;

  const tone = c.overdue ? 'text-rose-700' : 'text-slate-700';
  if (compact) return <span className={inherit ? 'font-semibold' : `disp text-2xl whitespace-nowrap ${c.overdue ? 'text-rose-700' : ''}`}>{c.text}</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${tone}`} title={`Deadline ${dateTime(deadline)}`}>
      <Clock className="w-4 h-4" />
      <span className="font-medium">{c.text}</span>
      <span className="text-slate-600">(by {dateTime(deadline)})</span>
    </span>
  );
}
