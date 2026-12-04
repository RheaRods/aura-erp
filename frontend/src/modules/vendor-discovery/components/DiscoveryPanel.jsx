import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Button, ErrorNote, Notice, EmptyBlock, Section } from '@/modules/procurement/components/ui';
import { vendorDiscoveryApi } from '../api/vendorDiscoveryApi';
import CandidateCard from './CandidateCard';

/**
 * Web vendor discovery for ONE procurement request, with a human in the loop.
 *
 * Props
 *   requestId   procurement_requests.id (uuid)
 *   canReview   true for manager / admin. The server enforces the role too; this only hides buttons.
 *   onChanged   called after a vendor is approved, so the host screen can reload its supplier list
 */
export default function DiscoveryPanel({ requestId, canReview = false, onChanged }) {
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [outcome, setOutcome] = useState(null); // answer of the last search: { status, message, ... }
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await vendorDiscoveryApi.listCandidates(requestId);
      setCandidates(res.candidates || []);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    setLoading(true);
    setOutcome(null);
    load();
  }, [load]);

  const search = async () => {
    setSearching(true);
    setError(null);
    try {
      const res = await vendorDiscoveryApi.search(requestId);
      setOutcome(res);
      await load();
    } catch (e) {
      setOutcome(null);
      setError(e.message);
    } finally {
      setSearching(false);
    }
  };

  const review = (action, done) => async (c, comment) => {
    setBusyId(c.id);
    setError(null);
    try {
      await vendorDiscoveryApi[action](c.id, { comment });
      await load();
      done?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const pending = candidates.filter(c => c.status === 'pending_review');
  const reviewed = candidates.filter(c => c.status !== 'pending_review');
  const hasSample = pending.some(c => c.is_sample);
  const none = outcome?.status === 'none_eligible' && pending.length === 0;

  return (
    <Section
      title="Find vendors on the web"
      action={
        <Button variant="primary" busy={searching} disabled={pending.length > 0 || loading} onClick={search}>
          <Search className="w-4 h-4" aria-hidden="true" /> {reviewed.length ? 'Search again' : 'Search the web'}
        </Button>
      }
    >
      <div className="space-y-3">
        <Notice tone="blue">
          Vendors found on the web are suggestions only. Nothing becomes a supplier until a manager approves it.
          Vendors that already declined this request are left out.
        </Notice>

        {error && <ErrorNote>{error}</ErrorNote>}
        {hasSample && (
          <Notice>Sample data: no live web search is connected, so these vendors are not real and cannot be approved.</Notice>
        )}
        {pending.length > 0 && !canReview && <Notice>These vendors are waiting for a manager or admin to review them.</Notice>}

        {loading && <p className="text-sm text-ink-400">Loading…</p>}

        {none && (
          <EmptyBlock
            title="No eligible vendors found"
            text={outcome.message || 'Revise the search, or add a vendor by hand in the Vendor Discovery module.'}
            action={<Button onClick={search} busy={searching}>Search again</Button>}
          />
        )}

        {pending.length > 0 && (
          <ul className="space-y-2" aria-label="Vendors waiting for review">
            {pending.map(c => (
              <CandidateCard
                key={c.id}
                candidate={c}
                canReview={canReview}
                busy={busyId === c.id}
                onApprove={review('approve', onChanged)}
                onReject={review('reject')}
              />
            ))}
          </ul>
        )}

        {reviewed.length > 0 && (
          <details>
            <summary className="text-sm text-ink-600 cursor-pointer">Already reviewed ({reviewed.length})</summary>
            <ul className="space-y-2 mt-2" aria-label="Reviewed vendors">
              {reviewed.map(c => (
                <CandidateCard key={c.id} candidate={c} canReview={false} busy={false} onApprove={() => {}} onReject={() => {}} />
              ))}
            </ul>
          </details>
        )}
      </div>
    </Section>
  );
}
