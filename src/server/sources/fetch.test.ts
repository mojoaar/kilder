import { describe, expect, it } from 'vitest';
import { fetchBytes, isPrivateIp, ScrapeError } from './fetch';

const publicLookup = async () => ({ address: '93.184.216.34' });

function fakeRequest(handler: (url: string) => Response | Promise<Response>): typeof fetch {
  return (async (input: string | URL | Request) => handler(String(input))) as typeof fetch;
}

describe('isPrivateIp', () => {
  it('blocks loopback, private, link-local and mapped addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fc00::1',
      'fd12::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ]) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
  });
  it('allows public addresses', () => {
    for (const ip of ['93.184.216.34', '1.1.1.1', '2606:2800:220:1:248:1893:25c8:1946']) {
      expect(isPrivateIp(ip), ip).toBe(false);
    }
  });
});

describe('fetchBytes', () => {
  it('rejects non-http schemes and private hosts before fetching', async () => {
    const request = fakeRequest(() => {
      throw new Error('should not fetch');
    });
    for (const url of [
      'ftp://example.com/',
      'file:///etc/passwd',
      'http://127.0.0.1/',
      'http://10.1.2.3/',
      'http://[::1]/',
      'http://localhost/',
      'http://printer.local/',
    ]) {
      await expect(fetchBytes(url, { lookup: publicLookup, request })).rejects.toBeInstanceOf(ScrapeError);
    }
  });

  it('rejects a hostname that resolves to a private address', async () => {
    const request = fakeRequest(() => new Response('ok'));
    await expect(
      fetchBytes('https://evil.example/', {
        lookup: async () => ({ address: '169.254.169.254' }),
        request,
      }),
    ).rejects.toThrow(/private/i);
  });

  it('blocks a redirect to loopback', async () => {
    const request = fakeRequest(
      () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } }),
    );
    await expect(
      fetchBytes('https://example.com/a', { lookup: publicLookup, request }),
    ).rejects.toThrow(/private|not allowed/i);
  });

  it('follows a public redirect and returns bytes', async () => {
    const request = fakeRequest((url) =>
      url.endsWith('/old')
        ? new Response(null, { status: 301, headers: { location: 'https://example.com/new' } })
        : new Response('<html>hi</html>', { headers: { 'content-type': 'text/html' } }),
    );
    const res = await fetchBytes('https://example.com/old', { lookup: publicLookup, request });
    expect(res.finalUrl).toBe('https://example.com/new');
    expect(res.bytes.toString('utf8')).toBe('<html>hi</html>');
    expect(res.contentType).toContain('text/html');
  });

  it('rejects a body larger than maxBytes', async () => {
    const request = fakeRequest(() => new Response('x'.repeat(100)));
    await expect(
      fetchBytes('https://example.com/', { lookup: publicLookup, request, maxBytes: 10 }),
    ).rejects.toThrow(/large/i);
  });

  it('rejects non-ok responses', async () => {
    const request = fakeRequest(() => new Response('nope', { status: 500 }));
    await expect(
      fetchBytes('https://example.com/', { lookup: publicLookup, request }),
    ).rejects.toThrow(/500/);
  });
});
