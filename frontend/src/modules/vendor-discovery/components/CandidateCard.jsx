import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button, StatusBadge, Notice } from '@/modules/procurement/components/ui';
import { inr } from '@/modules/procurement/utils/format';

/** Only http(s) links are ever rendered as links (search results are untrusted text). */
export function safeUrl(value) {
  try {
    const u = new URL(String(value));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

const hostOf = url => new URL(url).hostname.replace(/^www\./, '');
const MATCH_TONE = { high: 'green', medium: 'amber', low: 'slate' };

function Fact({ label, children }) {
  return (
    <div className="flex gap-2 text-sm">
      <dt className="w-28 flex-shrink-0 text-ink-500">{label}</dt>
      <dd className="text-ink-900">{children ?? <span className="text-ink-400">Not found</span>}</dd>
    </div>
  );
}

/** One web-found vendor: what the page said (with its source), and the manager's decision. */
export default function CandidateCard({ candidate: c, canReview, busy, onApprove, onReject }) {
  const [mode, setMode] = useState(null); // null | 'approve' | 'reject'
  const [comment, setComment] = useState('');
  const ev = c.evidence || {};
  const site = safeUrl(c.website);
  const sources = (ev.source_urls || []).map(safeUrl).filter(Boolean);
  const pending = c.status === 'pending_review';
  const rejectOk = comment.trim().length >= 3; // the server requires a reason of 3+ characters

  const close = () => { setMode(null); setComment(''); };

  return (
    <li className="border border-ink-200 rounded-2xl p-3 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink-900">{c.name}</p>
          {site ? (
            <a href={site} target="_blank" rel="noopener noreferrer" className="text-xs text-iris-700 hover:underline inline-flex items-center gap-1">
              {c.domain} <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-xs text-ink-500">{c.domain}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {c.is_sample && <StatusBadge tone="amber" label="Sample data" />}
          {c.product_match_score && <StatusBadge tone={MATCH_TONE[c.product_match_score]} label={`${c.product_match_score} match`} />}
          {!pending && <StatusBadge status={c.status === 'approved' ? 'approved' : 'rejected'} label={c.status} />}
        </div>
      </div>

      <dl className="mt-2 space-y-1">
        <Fact label="Listed price">{c.quoted_price != null ? inr(c.quoted_price) : null}</Fact>
        <Fact label="Delivery">{ev.delivery_info || null}</Fact>
        <Fact label="Public rating">{ev.rating != null ? `${ev.rating} / 5` : null}</Fact>
        <Fact label="Certifications">{ev.certifications?.length ? ev.certifications.join(', ') : null}</Fact>
        {(c.phone || c.email) && <Fact label="Contact">{[c.phone, c.email].filter(Boolean).join(' · ')}</Fact>}
        <Fact label="Sources">
          {sources.length ? (
            <span className="flex flex-wrap gap-x-3">
              {sources.map(s => (
                <a key={s} href={s} target="_blank" rel="noopener noreferrer" className="text-iris-700 hover:underline">{hostOf(s)}</a>
              ))}
            </span>
          ) : null}
        </Fact>
      </dl>

      {!pending && c.review_comment && <p className="mt-2 text-xs text-ink-500">Reviewer note: {c.review_comment}</p>}

      {pending && canReview && mode === null && (
        <div className="mt-3 flex gap-2">
          <Button variant="success" disabled={busy || c.is_sample} title={c.is_sample ? 'Sample data cannot become a supplier' : undefined} onClick={() => setMode('approve')}>Approve</Button>
          <Button variant="danger" disabled={busy} onClick={() => setMode('reject')}>Reject</Button>
        </div>
      )}

      {pending && canReview && mode && (
        <div className="mt-3 space-y-2">
          {mode === 'approve' && <Notice tone="blue">This adds {c.name} to the shared suppliers list as a discovered supplier.</Notice>}
          <label className="block text-xs text-ink-600">
            {mode === 'approve' ? 'Note (optional)' : 'Reason (required)'}
            <textarea
              value={comment}
              onChange={e => setComment(e.target.value)}
              rows={2}
              maxLength={1000}
              className="mt-1 w-full text-sm border border-ink-300 rounded-xl px-2 py-1"
            />
          </label>
          <div className="flex gap-2">
            {mode === 'approve' ? (
              <Button variant="success" busy={busy} onClick={async () => { await onApprove(c, comment.trim() || null); close(); }}>Confirm approval</Button>
            ) : (
              <Button variant="danger" busy={busy} disabled={!rejectOk} onClick={async () => { await onReject(c, comment.trim()); close(); }}>Confirm rejection</Button>
            )}
            <Button disabled={busy} onClick={close}>Cancel</Button>
          </div>
        </div>
      )}
    </li>
  );
}
