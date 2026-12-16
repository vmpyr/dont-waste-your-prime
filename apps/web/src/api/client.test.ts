import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, getInstance, listSpaces, patchSettings } from '@prime/contracts';
import { api, getClientId } from './client.ts';
import { instance } from './fixtures/data.ts';

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: new Headers(headers),
  } as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('api client', () => {
  it('sends web + client-id headers with same-origin credentials', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, instance));
    await api(getInstance, {});

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers as HeadersInit);
    expect(headers.get('X-Prime-Client')).toBe('web');
    expect(headers.get('X-Prime-Client-Id')).toBe(getClientId());
    expect(init.credentials).toBe('same-origin');
  });

  it('sends Idempotency-Key on idempotent writes', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, instance));
    await api(patchSettings, { body: { theme: 'dark' } }, { idempotencyKey: 'mutation-1' });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers as HeadersInit);
    expect(headers.get('Idempotency-Key')).toBe('mutation-1');
  });

  it('maps an error body to ApiError', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { error: { code: 'unauthenticated', message: 'nope' } }),
    );
    await expect(api(getInstance, {})).rejects.toMatchObject({
      name: 'ApiError',
      code: 'unauthenticated',
      status: 401,
    });
  });

  it('exposes X-Prime-Conflict', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, instance, { 'X-Prime-Conflict': 'overwritten' }),
    );
    const result = await api(getInstance, {});
    expect(result.conflict).toBe(true);
  });

  it('serializes query params', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, []));
    await api(listSpaces, { query: { archived: 1 } });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('/api/v1/spaces?archived=1');
  });

  it('resolves from fixtures when VITE_FIXTURES=1 without fetching', async () => {
    vi.stubEnv('VITE_FIXTURES', '1');
    const result = await api(getInstance, {});
    expect(result.data.name).toBe('Prime @ home');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// re-export for tree-shake safety
export { ApiError };