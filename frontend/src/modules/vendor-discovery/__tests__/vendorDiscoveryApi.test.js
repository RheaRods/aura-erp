import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/modules/procurement/api/accessCode', () => ({ accessHeaders: vi.fn(() => ({ 'X-Access-Code': 'abc' })), lock: vi.fn() }));
import api from '@/lib/api';
import { lock } from '@/modules/procurement/api/accessCode';
import { vendorDiscoveryApi } from '../api/vendorDiscoveryApi';

beforeEach(() => vi.clearAllMocks());

describe('vendorDiscoveryApi', () => {
  it('sends the access code on reads and writes', async () => {
    api.get.mockResolvedValue({ candidates: [] });
    api.post.mockResolvedValue({});
    await vendorDiscoveryApi.listCandidates('r1');
    await vendorDiscoveryApi.approve('c1', { comment: null });
    expect(api.get).toHaveBeenCalledWith('/api/vendor-discovery/requests/r1/candidates', expect.objectContaining({ headers: { 'X-Access-Code': 'abc' } }));
    expect(api.post).toHaveBeenCalledWith('/api/vendor-discovery/candidates/c1/approve', { comment: null }, { headers: { 'X-Access-Code': 'abc' } });
  });

  it('sends wider=true only when asked', async () => {
    api.post.mockResolvedValue({});
    await vendorDiscoveryApi.search('r1');
    await vendorDiscoveryApi.search('r1', { wider: true });
    expect(api.post.mock.calls[0][1]).toEqual({});
    expect(api.post.mock.calls[1][1]).toEqual({ wider: true });
  });

  it('asks for the access code again on a 401', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('Enter the access code'), { status: 401 }));
    await expect(vendorDiscoveryApi.search('r1')).rejects.toThrow();
    expect(lock).toHaveBeenCalled();
  });
});
