// Optional tests (same setup as DiscoveryPanel.test.jsx).
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/auth/CurrentUserContext', () => ({ useCurrentUser: vi.fn() }));
vi.mock('@/modules/procurement/api/procurementApi', () => ({ default: { listRequests: vi.fn() } }));
vi.mock('@/modules/procurement/api/accessCode', () => ({ useLocked: vi.fn() }));
vi.mock('@/modules/procurement/components/AccessCodeForm', () => ({ default: () => <p>access code form</p> }));
vi.mock('../components/DiscoveryPanel', () => ({
  default: ({ requestId, canReview }) => <p>panel {requestId} review={String(canReview)}</p>,
}));
import { useCurrentUser } from '@/lib/auth/CurrentUserContext';
import procurementApi from '@/modules/procurement/api/procurementApi';
import { useLocked } from '@/modules/procurement/api/accessCode';
import DiscoveryPage from '../pages/DiscoveryPage';
import { navigateTo, onNavigate } from '../navigation';

const req = (o = {}) => ({ id: 'r1', product: { product_name: 'Dark Chocolate', unit_of_measure: 'kg' }, quantity: 20, priority: 'high', ...o });

afterEach(cleanup);
beforeEach(() => {
  vi.resetAllMocks();
  // small screen: tapping a row opens the drawer (on a wide screen it only picks the row)
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  useLocked.mockReturnValue(false);
  useCurrentUser.mockReturnValue({ profile: { role: 'manager' } });
  procurementApi.listRequests.mockResolvedValue({ data: [req(), req({ id: 'r2', product: { product_name: 'Rice' }, quantity: 5, priority: 'low' })] });
});

const row = name => screen.getByRole('button', { name: new RegExp(name) });

describe('DiscoveryPage', () => {
  it('asks only for requests that wait for suppliers, and lists them', async () => {
    render(<DiscoveryPage />);
    expect(await screen.findByRole('button', { name: /Dark Chocolate/ })).toBeInTheDocument();
    expect(row('Rice')).toBeInTheDocument();
    expect(procurementApi.listRequests.mock.calls[0][0]).toMatchObject({ status: 'pending' });
  });

  it('the number cards show real counts from the list', async () => {
    render(<DiscoveryPage />);
    await screen.findByRole('button', { name: /Dark Chocolate/ });
    const card = label => [...document.querySelectorAll('.rise.rounded-3xl')].find(c => c.textContent.startsWith(label));
    expect(card('Waiting for suppliers')).toHaveTextContent('2requests');
    expect(card('Urgent')).toHaveTextContent('0requests');
    expect(card('High')).toHaveTextContent('1request');
    expect(card('Medium or low')).toHaveTextContent('1requests');
  });

  it('opens the vendors drawer for the request you pick; a manager may review', async () => {
    render(<DiscoveryPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Dark Chocolate/ }));
    expect(screen.getByText('panel r1 review=true')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Vendors for Dark Chocolate/ })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByText('panel r1 review=true')).not.toBeInTheDocument();
    await userEvent.click(row('Rice'));
    expect(screen.getByText('panel r2 review=true')).toBeInTheDocument();
  });

  it('a buyer can search but not review, and is told why', async () => {
    useCurrentUser.mockReturnValue({ profile: { role: 'buyer' } });
    render(<DiscoveryPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Dark Chocolate/ }));
    expect(screen.getByText('panel r1 review=false')).toBeInTheDocument();
    expect(screen.getByText(/Only a manager can add a vendor/)).toBeInTheDocument();
  });

  it('filters the list by priority', async () => {
    render(<DiscoveryPage />);
    await screen.findByRole('button', { name: /Dark Chocolate/ });
    await userEvent.click(screen.getByRole('button', { name: /^low/ }));
    expect(screen.queryByRole('button', { name: /Dark Chocolate/ })).not.toBeInTheDocument();
    expect(row('Rice')).toBeInTheDocument();
  });

  it('says so when nothing is waiting', async () => {
    procurementApi.listRequests.mockResolvedValue({ data: [] });
    render(<DiscoveryPage />);
    expect(await screen.findByText('Nothing is waiting')).toBeInTheDocument();
  });

  it('shows an error and does not pretend the list is empty', async () => {
    procurementApi.listRequests.mockRejectedValue(new Error('boom'));
    render(<DiscoveryPage />);
    expect(await screen.findByText(/Couldn't load the requests: boom/)).toBeInTheDocument();
    expect(screen.queryByText('Nothing is waiting')).not.toBeInTheDocument();
  });

  it('shows the access code form, and loads nothing, while locked', async () => {
    useLocked.mockReturnValue(true);
    render(<DiscoveryPage />);
    expect(screen.getByText('access code form')).toBeInTheDocument();
    expect(procurementApi.listRequests).not.toHaveBeenCalled();
  });

  it('Back to Procurement asks the app to go to the procurement page', async () => {
    const seen = vi.fn();
    const off = onNavigate(seen);
    render(<DiscoveryPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Back to Procurement/ }));
    expect(seen).toHaveBeenCalledWith('procurement');
    off();
  });
});

describe('DiscoveryPage request types', () => {
  it('labels each request and explains when search is open', async () => {
    procurementApi.listRequests.mockResolvedValue({ data: [req({ id: 'r2', product: { product_name: 'Rice' }, request_type: 'reorder' }), req({ request_type: 'new_item' })] });
    render(<DiscoveryPage />);
    await screen.findByRole('button', { name: /Dark Chocolate/ });
    expect(row('Dark Chocolate')).toHaveTextContent('New item');
    expect(row('Rice')).toHaveTextContent('Restock');
    // search is open for every request, so the old "only when no vendor matches" rule is gone
    expect(screen.queryByText(/Web search opens only/)).toBeNull();
    expect(screen.getByText(/Next: search for vendors near the shop/)).toBeInTheDocument();
  });

  it('a new item says search is the next step', async () => {
    procurementApi.listRequests.mockResolvedValue({ data: [req({ request_type: 'new_item' })] });
    render(<DiscoveryPage />);
    expect(await screen.findByText(/Next: search for vendors near the shop/)).toBeInTheDocument();
  });
});

describe('navigation', () => {
  it('delivers the route to listeners, and stops after cleanup', () => {
    const seen = vi.fn();
    const off = onNavigate(seen);
    navigateTo('discovery');
    off();
    navigateTo('inventory');
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith('discovery');
  });
});
