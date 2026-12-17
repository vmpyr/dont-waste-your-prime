import { describe, expect, it, vi } from 'vitest';
import type { LookupAddress } from 'node:dns';
import { isBlockedAddress, safeFetch } from '../../src/services/notify/ssrf.ts';

/** Fake resolver: hostname -> addresses; unknown hosts reject. */
function lookupFnFor(
  map: Record<string, string[]>,
): (hostname: string) => Promise<LookupAddress[]> {
  return async (hostname: string): Promise<LookupAddress[]> => {
    const addrs = map[hostname];
    if (!addrs) throw new Error('ENOTFOUND ' + hostname);
    return addrs.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
}

const okFetch = async (): Promise<Response> => new Response('ok', { status: 200 });

describe('isBlockedAddress', () => {
  it('blocks loopback/private/link-local/CGNAT/multicast/reserved IPv4', () => {
    for (const ip of [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.5.5',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
  });
  it('allows public IPv4', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34']) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });
  it('blocks loopback/ULA/link-local/multicast IPv6', () => {
    for (const ip of ['::1', '::', 'fc00::1', 'fd00::1', 'fe80::1', 'ff02::1']) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
  });
  it('allows public IPv6', () => {
    for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888']) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });
  it('applies IPv4 rules to IPv4-mapped IPv6 addresses', () => {
    expect(isBlockedAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedAddress('::ffff:10.0.0.1')).toBe(true);
    expect(isBlockedAddress('::ffff:8.8.8.8')).toBe(false);
  });
});

describe('safeFetch', () => {
  it('rejects hosts resolving to a private address', async () => {
    await expect(
      safeFetch(
        'http://internal.local/msg',
        {},
        { lookupFn: lookupFnFor({ 'internal.local': ['10.0.0.1'] }), fetchFn: okFetch },
      ),
    ).rejects.toMatchObject({ name: 'SafeFetchError', reason: 'blocked' });
  });

  it('rejects direct private IP literals', async () => {
    await expect(
      safeFetch(
        'http://127.0.0.1/msg',
        {},
        { lookupFn: lookupFnFor({ '127.0.0.1': ['127.0.0.1'] }), fetchFn: okFetch },
      ),
    ).rejects.toMatchObject({ name: 'SafeFetchError', reason: 'blocked' });
  });

  it('rejects unresolvable hosts without fetching', async () => {
    const fetchFn = vi.fn(okFetch);
    await expect(
      safeFetch('http://nope.invalid/msg', {}, { lookupFn: lookupFnFor({}), fetchFn }),
    ).rejects.toMatchObject({ name: 'SafeFetchError', reason: 'blocked' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('allows private targets when allowPrivate is set', async () => {
    const res = await safeFetch(
      'http://internal.local/msg',
      {},
      {
        allowPrivate: true,
        lookupFn: lookupFnFor({ 'internal.local': ['10.0.0.1'] }),
        fetchFn: okFetch,
      },
    );
    expect(res.status).toBe(200);
  });

  it('rejects non-http(s) schemes', async () => {
    await expect(safeFetch('file:///etc/passwd', {}, { fetchFn: okFetch })).rejects.toMatchObject({
      name: 'SafeFetchError',
      reason: 'unsupported',
    });
  });

  it('treats redirects as failure (redirect: manual)', async () => {
    const fetchFn = async (): Promise<Response> =>
      new Response('moved', { status: 302, headers: { location: 'https://evil.example' } });
    await expect(
      safeFetch(
        'https://a.example/x',
        {},
        { lookupFn: lookupFnFor({ 'a.example': ['93.184.216.34'] }), fetchFn },
      ),
    ).rejects.toMatchObject({
      name: 'SafeFetchError',
      reason: 'redirect',
    });
  });

  it('passes redirect:manual down to the fetch implementation', async () => {
    let sentInit: RequestInit | undefined;
    const fetchFn = async (_url: string, init?: RequestInit): Promise<Response> => {
      sentInit = init;
      return new Response('ok', { status: 200 });
    };
    await safeFetch(
      'https://a.example/x',
      {},
      { lookupFn: lookupFnFor({ 'a.example': ['93.184.216.34'] }), fetchFn },
    );
    expect(sentInit?.redirect).toBe('manual');
  });

  it('aborts after the timeout', async () => {
    const fetchFn = async (_url: string, init?: RequestInit): Promise<Response> => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    };
    await expect(
      safeFetch(
        'https://a.example/x',
        {},
        { lookupFn: lookupFnFor({ 'a.example': ['93.184.216.34'] }), fetchFn, timeoutMs: 10 },
      ),
    ).rejects.toThrow('aborted');
  });
});
