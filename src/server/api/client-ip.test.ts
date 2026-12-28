import { describe, expect, it } from 'vitest';
import { clientIp, parseTrustedProxies, withClientIp } from './client-ip';

function headers(init: Record<string, string> = {}): Headers {
  return new Headers(init);
}

describe('clientIp', () => {
  it('returns the literal direct when no trusted proxies are configured', () => {
    expect(clientIp(headers({ 'x-forwarded-for': '198.51.100.7' }))).toBe('direct');
    expect(clientIp(headers({ 'x-forwarded-for': '198.51.100.7, 203.0.113.9' }))).toBe('direct');
    expect(clientIp(headers({ 'x-real-ip': '198.51.100.7' }))).toBe('direct');
    expect(clientIp(undefined)).toBe('direct');
    expect(clientIp(headers(), [])).toBe('direct');
  });

  it('ignores x-real-ip even when trusted proxies are configured', () => {
    expect(clientIp(headers({ 'x-real-ip': '198.51.100.7' }), ['10.0.0.1'])).toBe('unknown');
  });

  it('selects the first untrusted hop right-to-left', () => {
    const proxies = ['10.0.0.0/8'];
    expect(clientIp(headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' }), proxies)).toBe('198.51.100.7');
    expect(clientIp(headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1, 10.0.0.2' }), proxies)).toBe('198.51.100.7');
    expect(clientIp(headers({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2' }), proxies)).toBe('unknown');
  });

  it('matches exact IPv4 and IPv6 proxies', () => {
    expect(clientIp(headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' }), ['10.0.0.1'])).toBe('198.51.100.7');
    expect(clientIp(headers({ 'x-forwarded-for': '198.51.100.7, 2001:db8::1' }), ['2001:db8::1'])).toBe('198.51.100.7');
    expect(clientIp(headers({ 'x-forwarded-for': '10.0.0.1' }), ['10.0.0.1'])).toBe('unknown');
  });

  it('handles bracketed and bracket-free IPv6 hops', () => {
    const proxies = ['10.0.0.0/8'];
    expect(clientIp(headers({ 'x-forwarded-for': '[2001:db8:1:2::3], 10.0.0.1' }), proxies)).toBe('2001:db8:1:2::3');
    expect(clientIp(headers({ 'x-forwarded-for': '2001:db8:1:2::3, 10.0.0.1' }), proxies)).toBe('2001:db8:1:2::3');
  });

  it('returns unknown for malformed, zone-indexed and ambiguous hops', () => {
    const proxies = ['10.0.0.0/8'];
    expect(clientIp(headers({ 'x-forwarded-for': 'garbage, 10.0.0.1' }), proxies)).toBe('unknown');
    expect(clientIp(headers({ 'x-forwarded-for': 'fe80::1%eth0, 10.0.0.1' }), proxies)).toBe('unknown');
    expect(clientIp(headers({ 'x-forwarded-for': 'host.example.com, 10.0.0.1' }), proxies)).toBe('unknown');
  });
});

describe('parseTrustedProxies', () => {
  it('accepts an empty or missing value', () => {
    expect(parseTrustedProxies(undefined)).toEqual([]);
    expect(parseTrustedProxies('')).toEqual([]);
    expect(parseTrustedProxies('   ')).toEqual([]);
  });

  it('normalizes exact IPs and CIDRs', () => {
    expect(parseTrustedProxies('10.0.0.1, 192.168.1.1')).toEqual(['10.0.0.1', '192.168.1.1']);
    expect(parseTrustedProxies('10.0.0.0/8, 172.16.0.0/12')).toEqual(['10.0.0.0/8', '172.16.0.0/12']);
    expect(parseTrustedProxies('[2001:db8::1], [2001:db8::]/32')).toEqual(['2001:db8::1', '2001:db8::/32']);
    expect(parseTrustedProxies('  10.0.0.1  ,  10.0.0.0/8 ')).toEqual(['10.0.0.1', '10.0.0.0/8']);
  });

  it('rejects malformed entries', () => {
    expect(() => parseTrustedProxies('garbage')).toThrow();
    expect(() => parseTrustedProxies('10.0.0.0/33')).toThrow();
    expect(() => parseTrustedProxies('2001:db8::/129')).toThrow();
    expect(() => parseTrustedProxies('10.0.0.0/abc')).toThrow();
    expect(() => parseTrustedProxies('fe80::1%eth0')).toThrow();
    expect(() => parseTrustedProxies('10.0.0.1, nope')).toThrow();
  });
});

/**
 * Mimics Next 16's `proxyNextRequest`: the get trap forwards to the target with
 * the receiver set to the target (not the proxy), which is what breaks Undici's
 * Request brand check on `new Request(proxy, …)`.
 */
function proxiedRequest(req: Request): Request {
  return new Proxy(req, {
    get(target, prop) {
      return Reflect.get(target, prop, target);
    },
  }) as unknown as Request;
}

describe('withClientIp', () => {
  it('reconstructs a proxied POST request, preserving method/url/headers/body and overwriting the IP', async () => {
    const body = JSON.stringify({ email: 'a@b.c', password: 'x' });
    const req = proxiedRequest(
      new Request('http://localhost/api/auth/sign-in/email', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer session-token',
          cookie: 'kilder.session=abc',
          'x-kilder-client-ip': 'spoofed',
          'x-forwarded-for': '198.51.100.7, 10.0.0.1',
        },
        body,
      }),
    );
    const wrapped = withClientIp(req, ['10.0.0.0/8']);
    expect(wrapped.url).toBe('http://localhost/api/auth/sign-in/email');
    expect(wrapped.method).toBe('POST');
    expect(wrapped.headers.get('content-type')).toBe('application/json');
    expect(wrapped.headers.get('authorization')).toBe('Bearer session-token');
    expect(wrapped.headers.get('cookie')).toBe('kilder.session=abc');
    expect(wrapped.headers.get('x-kilder-client-ip')).toBe('198.51.100.7');
    expect(await wrapped.text()).toBe(body);
  });

  it('sets direct in direct mode for a proxied POST request', async () => {
    const body = JSON.stringify({ email: 'a@b.c', password: 'x' });
    const req = proxiedRequest(
      new Request('http://localhost/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-kilder-client-ip': 'spoofed' },
        body,
      }),
    );
    const wrapped = withClientIp(req);
    expect(wrapped.headers.get('x-kilder-client-ip')).toBe('direct');
    expect(await wrapped.text()).toBe(body);
  });

  it('handles a proxied GET request with an empty body without forcing duplex', () => {
    const req = proxiedRequest(new Request('http://localhost/api/auth/session', { method: 'GET' }));
    const wrapped = withClientIp(req, ['10.0.0.0/8']);
    expect(wrapped.method).toBe('GET');
    expect(wrapped.url).toBe('http://localhost/api/auth/session');
    expect(wrapped.body).toBeNull();
    expect(wrapped.headers.get('x-kilder-client-ip')).toBe('unknown');
  });

  it('overwrites a caller-supplied x-kilder-client-ip with the resolver result', () => {
    const req = new Request('http://localhost/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'x-kilder-client-ip': 'spoofed', 'x-forwarded-for': '198.51.100.7, 10.0.0.1' },
      body: JSON.stringify({ email: 'a@b.c' }),
    });
    const wrapped = withClientIp(req, ['10.0.0.0/8']);
    expect(wrapped.headers.get('x-kilder-client-ip')).toBe('198.51.100.7');
  });

  it('sets direct in direct mode and preserves the request body', async () => {
    const body = JSON.stringify({ email: 'a@b.c', password: 'x' });
    const req = new Request('http://localhost/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'x-kilder-client-ip': 'spoofed', 'content-type': 'application/json' },
      body,
    });
    const wrapped = withClientIp(req);
    expect(wrapped.headers.get('x-kilder-client-ip')).toBe('direct');
    expect(await wrapped.text()).toBe(body);
  });
});
