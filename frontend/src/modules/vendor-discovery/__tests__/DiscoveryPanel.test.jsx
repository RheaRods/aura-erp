// Optional tests. The repo has no frontend test runner yet; to run them:
//   cd frontend && npm i -D vitest jsdom @testing-library/react @testing-library/user-event
//   (vitest needs `test: { environment: 'jsdom' }` and the '@' alias in vite.config.js)
//   npx vitest run src/modules/vendor-discovery
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api/vendorDiscoveryApi', () => ({
  vendorDiscoveryApi: { listCandidates: vi.fn(), search: vi.fn(), approve: vi.fn(), reject: vi.fn() },
}));
import { vendorDiscoveryApi as api } from '../api/vendorDiscoveryApi';
import DiscoveryPanel from '../components/DiscoveryPanel';
import { safeUrl } from '../components/CandidateCard';

const cand = (o = {}) => ({
  id: 'c1', request_id: 'r1', search_round: 1, name: 'Goa Foods', domain: 'goafoods.example', website: 'https://goafoods.example',
  phone: null, email: null, city: 'Goa', product_name_raw: 'Dark Chocolate Bar', quoted_price: 118.5, product_match_score: 'high',
  evidence: { listed_price: 118.5, delivery_info: 'Delivery in 2-3 days', rating: 4.3, certifications: ['FSSAI'], source_urls: ['https://goafoods.example/choc'] },
  is_sample: false, status: 'pending_review', review_comment: null, supplier_id: null, ...o,
});

afterEach(cleanup); // vitest does not do this by itself unless `globals: true`

beforeEach(() => {
  vi.resetAllMocks();
  api.listCandidates.mockResolvedValue({ candidates: [] });
});

describe('DiscoveryPanel', () => {
  it('shows a pending vendor with its facts and source link; missing facts say "Not found"', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ evidence: { source_urls: ['https://goafoods.example/choc'], certifications: [] }, quoted_price: null })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    expect(await screen.findByText('Goa Foods')).toBeInTheDocument();
    expect(screen.getAllByText('Not found').length).toBeGreaterThanOrEqual(3); // price, delivery, rating, certifications
    // the website link and the source link both point at goafoods.example: every external link must be safe
    const links = screen.getAllByRole('link', { name: /goafoods\.example/ });
    expect(links).toHaveLength(2);
    links.forEach(a => {
      expect(a).toHaveAttribute('rel', 'noopener noreferrer');
      expect(a).toHaveAttribute('target', '_blank');
    });
  });

  it('runs a search and shows "No eligible vendors found" when nothing comes back', async () => {
    api.search.mockResolvedValue({ status: 'none_eligible', message: 'No eligible vendors found. Revise the search or add a vendor manually.', candidates: [] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    await userEvent.click(await screen.findByRole('button', { name: /search near the shop/i }));
    expect(await screen.findByText('No eligible vendors found')).toBeInTheDocument();
    expect(api.search).toHaveBeenCalledWith('r1', {});
  });

  it('shows the server message when the search service is down', async () => {
    api.search.mockRejectedValue(new Error('Vendor search is unavailable right now. Add a vendor manually.'));
    render(<DiscoveryPanel requestId="r1" canReview />);
    await userEvent.click(await screen.findByRole('button', { name: /search near the shop/i }));
    expect(await screen.findByText(/unavailable right now/i)).toBeInTheDocument();
  });

  it('approval needs a confirm step, then calls the API and tells the host', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand()] });
    api.approve.mockResolvedValue({ status: 'approved', supplier_id: 7 });
    const onChanged = vi.fn();
    render(<DiscoveryPanel requestId="r1" canReview onChanged={onChanged} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(api.approve).not.toHaveBeenCalled(); // first click only opens the confirm step
    await userEvent.click(screen.getByRole('button', { name: /confirm approval/i }));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith('c1', { comment: null }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('rejection is blocked until a reason of 3+ characters is typed', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand()] });
    api.reject.mockResolvedValue({ status: 'rejected' });
    render(<DiscoveryPanel requestId="r1" canReview />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    const confirm = screen.getByRole('button', { name: /confirm rejection/i });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/reason/i), 'ab');
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/reason/i), 'c');
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(api.reject).toHaveBeenCalledWith('c1', { comment: 'abc' }));
  });

  it('sample vendors are labelled and cannot be approved', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ is_sample: true, name: 'Sample Wholesale Traders' })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    expect(await screen.findByText(/sample data: no live web search/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
  });

  it('buyers see no review buttons, only a waiting message', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand()] });
    render(<DiscoveryPanel requestId="r1" canReview={false} />);
    expect(await screen.findByText('Goa Foods')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText(/waiting for a manager/i)).toBeInTheDocument();
  });

  it('search is disabled while vendors are still waiting for review', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand()] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    await screen.findByText('Goa Foods');
    expect(screen.getByRole('button', { name: /search near the shop/i })).toBeDisabled();
  });

  it('reviewed vendors are listed under "Already reviewed", with no buttons', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ id: 'c2', name: 'Old Vendor', status: 'rejected', review_comment: 'Too slow' })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    expect(await screen.findByText(/already reviewed \(1\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('safeUrl', () => {
  it('only lets http(s) through', () => {
    expect(safeUrl('https://a.example/x')).toBe('https://a.example/x');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,hi')).toBeNull();
    expect(safeUrl('not a url')).toBeNull();
  });

  it('a javascript: source is never rendered as a link', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ evidence: { source_urls: ['javascript:alert(1)'], certifications: [] } })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    const card = (await screen.findByText('Goa Foods')).closest('li');
    expect(within(card).queryAllByRole('link').every(a => !a.getAttribute('href').startsWith('javascript'))).toBe(true);
  });

  it('"Search wider" asks the server for all of India, and only appears after a search', async () => {
    api.search.mockResolvedValue({ status: 'none_eligible', message: 'No new vendors found.', candidates: [] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    await screen.findByRole('button', { name: /search near the shop/i });
    expect(screen.queryByRole('button', { name: /search wider/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /search near the shop/i }));
    await screen.findByText('No eligible vendors found');
    await userEvent.click(screen.getAllByRole('button', { name: /search wider/i })[0]);
    await waitFor(() => expect(api.search).toHaveBeenLastCalledWith('r1', { wider: true }));
  });

  it('says "Search is not set up yet" and shows no vendors when the server has no key', async () => {
    api.search.mockResolvedValue({ status: 'not_configured', message: 'Search is not set up yet.', candidates: [] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    await userEvent.click(await screen.findByRole('button', { name: /search near the shop/i }));
    expect(await screen.findByText('Search is not set up yet.')).toBeInTheDocument();
    expect(screen.queryByText('Goa Foods')).toBeNull();
  });

  it('shows the city, a nearness badge, phone and email, and a call-to-verify note', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ city: 'Margao', phone: '98765 43210', email: 'a@b.example', evidence: { nearness: 'local', source_urls: [] } })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    expect(await screen.findByText('Margao')).toBeInTheDocument();
    expect(screen.getByText('Near the shop')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '98765 43210' })).toHaveAttribute('href', 'tel:9876543210');
    expect(screen.getByRole('link', { name: 'a@b.example' })).toHaveAttribute('href', 'mailto:a@b.example');
    expect(screen.getByText(/Call the vendor to check the price and delivery/)).toBeInTheDocument();
  });

  it('without an email it says to call; without a city it says the location is not known', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ city: null, phone: '98765 43210', email: null, evidence: { source_urls: [] } })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    expect(await screen.findByText('No email found. Call them.')).toBeInTheDocument();
    expect(screen.getByText('Location not known')).toBeInTheDocument();
  });

  it('a marketplace company page (no domain) is shown by its page, not as an empty line', async () => {
    api.listCandidates.mockResolvedValue({ candidates: [cand({ domain: null, website: 'https://indiamart.com/proddetail/bread-1.html' })] });
    render(<DiscoveryPanel requestId="r1" canReview />);
    expect(await screen.findByText(/Page on indiamart\.com/)).toBeInTheDocument();
  });
});
