import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button, StatusBadge, Notice, inputClass } from '@/modules/procurement/components/ui';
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
const NEAR_LABEL = { local: 'Near the shop', goa: 'In Goa', nearby: 'Nearby town', india: 'Elsewhere in India' };
const MATCH_TONE = { high: 'green', medium: 'amber', low: 'slate' };

function Fact({ label, children }) {
  return (
    <div className="flex gap-2 text-sm">
      <dt className="w-28 flex-shrink-0 text-ink-500">{label}</dt>
      <dd className="text-ink-900">{children ?? <span className="text-ink-500">Not found</span>}</dd>
    </div>
  );
}

/** One web-found vendor: what the page said (with its source), and the manager's decision. */
export default function CandidateCard({ candidate: c, canReview, busy, onApprove, onReject }) {
  const [mode, setMode] = useState(null); // null | 'approve' | 'reject'
  const [comment, setComment] = useState('');
  const ev = c.evidence || {};
  const near = c.nearness || ev.nearness;
  const site = safeUrl(c.website);
  const sources = (ev.source_urls || []).map(safeUrl).filter(Boolean);
  const pending = c.status === 'pending_review';
  const rejectOk = comment.trim().length >= 3; // the server requires a reason of 3+ characters

  const close = () => { setMode(null); setComment(''); };

  return (
    <li className="rise rounded-[20px] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[17px] leading-snug font-bold text-ink-900">{c.name}</p>
          {site ? (
            <a href={site} target="_blank" rel="noopener noreferrer" className="text-[13px] text-iris-700 hover:underline inline-flex items-center gap-1">
              {c.domain || `Page on ${hostOf(site)}`} <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-[13px] text-ink-500">{c.domain || 'No website'}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {c.is_sample && <StatusBadge tone="amber" label="Sample data" />}
          {near && <StatusBadge tone={near === 'india' ? 'slate' : 'green'} label={NEAR_LABEL[near]} />}
          {c.product_match_score && <StatusBadge tone={MATCH_TONE[c.product_match_score]} label={`${c.product_match_score} match`} />}
          {!pending && <StatusBadge status={c.status === 'approved' ? 'approved' : 'rejected'} label={c.status} />}
        </div>
      </div>

      <dl className="mt-2 space-y-1">
        <Fact label="Listed price">{c.quoted_price != null ? inr(c.quoted_price) : null}</Fact>
        <Fact label="Delivery">{ev.delivery_info || null}</Fact>
        <Fact label="Public rating">{ev.rating != null ? `${ev.rating} / 5` : null}</Fact>
        <Fact label="Certifications">{ev.certifications?.length ? ev.certifications.join(', ') : null}</Fact>
        <Fact label="City">{c.city || 'Location not known'}</Fact>
        <Fact label="Phone">{c.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="text-iris-700 hover:underline">{c.phone}</a> : null}</Fact>
        <Fact label="Email">{c.email ? <a href={`mailto:${c.email}`} className="text-iris-700 hover:underline break-all">{c.email}</a> : <span className="font-semibold">{c.phone ? 'No email found. Call them.' : 'No email found'}</span>}</Fact>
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

      {!pending && c.review_comment && <p className="mt-2 text-[13px] text-ink-500">Reviewer note: {c.review_comment}</p>}

      {pending && <p className="mt-2 text-[13px] text-ink-500">Details from the web can be old. Call the vendor to check the price and delivery before you approve.</p>}

      {pending && canReview && mode === null && (
        <div className="mt-3 flex gap-2">
          <Button variant="success" disabled={busy || c.is_sample} title={c.is_sample ? 'Sample data cannot become a supplier' : undefined} onClick={() => setMode('approve')}>Approve</Button>
          <Button variant="danger" disabled={busy} onClick={() => setMode('reject')}>Reject</Button>
        </div>
      )}

      {pending && canReview && mode && (
        <div className="mt-3 space-y-2">
          {mode === 'approve' && <Notice tone="blue">This adds {c.name} to the shared suppliers list as a discovered supplier.</Notice>}
          <label className="block text-[13px] font-semibold text-ink-700">
            {mode === 'approve' ? 'Note (optional)' : 'Reason (required)'}
            <textarea
              value={comment}
              onChange={e => setComment(e.target.value)}
              rows={2}
              maxLength={1000}
              className={`${inputClass} mt-1`}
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
