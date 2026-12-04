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
  useLocked.mockReturnValue(false);
  useCurrentUser.mockReturnValue({ profile: { role: 'manager' } });
  procurementApi.listRequests.mockResolvedValue({ data: [req(), req({ id: 'r2', product: { product_name: 'Rice' }, quantity: 5, priority: 'low' })] });
});

describe('DiscoveryPage', () => {
  it('asks only for requests that wait for suppliers, and lists them', async () => {
    render(<DiscoveryPage />);
    expect(await screen.findByText('Dark Chocolate')).toBeInTheDocument();
    expect(screen.getByText('Rice')).toBeInTheDocument();
    expect(procurementApi.listRequests.mock.calls[0][0]).toMatchObject({ status: 'pending' });
    expect(screen.getByText('Pick a request')).toBeInTheDocument();
  });

  it('opens the search for the request you pick; a manager may review', async () => {
    render(<DiscoveryPage />);
    await userEvent.click(await screen.findByText('Dark Chocolate'));
    expect(screen.getByText('panel r1 review=true')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Rice'));
    expect(screen.getByText('panel r2 review=true')).toBeInTheDocument();
  });

  it('a buyer can search but not review, and is told why', async () => {
    useCurrentUser.mockReturnValue({ profile: { role: 'buyer' } });
    render(<DiscoveryPage />);
    await userEvent.click(await screen.findByText('Dark Chocolate'));
    expect(screen.getByText('panel r1 review=false')).toBeInTheDocument();
    expect(screen.getByText(/Only a manager or an admin/)).toBeInTheDocument();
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
