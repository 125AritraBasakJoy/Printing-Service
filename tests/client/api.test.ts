import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '../../src/services/api';

describe('api client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls auth, bundle, and store endpoints and throws on errors', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, googleEnabled: false, googleClientId: null, devLoginEnabled: true }))
    );
    const cfg = await api.getAuthConfig();
    expect(cfg.devLoginEnabled).toBe(true);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), { status: 401 }));
    expect(await api.getCurrentUser()).toBeNull();

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, user: { id: 'u1', name: 'A' } })));
    expect((await api.getCurrentUser())?.id).toBe('u1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, user: { id: 'u1' } })));
    expect((await api.loginWithGoogle('tok')).id).toBe('u1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, user: { id: 'u1' } })));
    expect((await api.devLogin()).id).toBe('u1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true })));
    await api.logout();

    const file = new File(['hello'], 'hello.txt', { type: 'text/plain' });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, accessKey: 'AAAA-BBBB', bundle: { id: 'b1' } }))
    );
    const up = await api.uploadBundle({
      files: [file],
      uploadType: 'single',
      title: 'My Doc',
      allowDownload: true,
      autoDeleteAfterPrint: false,
      expirationHours: 24,
    });
    expect(up.accessKey).toBe('AAAA-BBBB');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, bundles: [] })));
    expect(await api.getMyBundles()).toEqual([]);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, bundle: { id: 'b1' } })));
    expect((await api.updateBundle('b1', { allowDownload: false })).id).toBe('b1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true })));
    await api.deleteBundle('b1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, bundle: { id: 'b1' } })));
    expect((await api.getStoreBundle('aaaa-bbbb')).id).toBe('b1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, wiped: true, bundle: { id: 'b1' } })));
    expect((await api.markStorePrinted('aaaa-bbbb')).wiped).toBe(true);

    expect(api.getStoreFileUrl('aaaa-bbbb', 'd1', false)).toBe('/api/store/AAAA-BBBB/files/d1');
    expect(api.getStoreFileUrl('aaaa-bbbb', 'd1', true)).toBe('/api/store/AAAA-BBBB/files/d1?download=1');
    expect(api.getOwnerFileUrl('b1', 'd1')).toBe('/api/bundles/b1/files/d1');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: false }), { status: 500 }));
    await expect(api.getMyBundles()).rejects.toThrow('Request failed (500)');
  });
});
