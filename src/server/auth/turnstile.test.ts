import { afterEach, describe, expect, it, vi } from 'vitest';
import { verifyTurnstile } from './turnstile';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('verifyTurnstile', () => {
  it('posts the secret, token and optional remote IP and accepts success', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      verifyTurnstile({ secret: 'secret-key', token: 'token-value', remoteIp: '203.0.113.5' }),
    ).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init.method).toBe('POST');
    const body = init.body as URLSearchParams;
    expect(body.get('secret')).toBe('secret-key');
    expect(body.get('response')).toBe('token-value');
    expect(body.get('remoteip')).toBe('203.0.113.5');
  });

  it('omits remoteip when it is not provided', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(verifyTurnstile({ secret: 'secret-key', token: 'token-value' })).resolves.toBe(true);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.body as URLSearchParams).has('remoteip')).toBe(false);
  });

  it('rejects when Cloudflare reports failure', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 200 })) as unknown as typeof fetch;
    await expect(verifyTurnstile({ secret: 'secret-key', token: 'bad-token' })).resolves.toBe(false);
  });

  it('rejects non-ok responses', async () => {
    globalThis.fetch = vi.fn(async () => new Response('unavailable', { status: 503 })) as unknown as typeof fetch;
    await expect(verifyTurnstile({ secret: 'secret-key', token: 'token-value' })).resolves.toBe(false);
  });

  it('fails closed on network errors', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    await expect(verifyTurnstile({ secret: 'secret-key', token: 'token-value' })).resolves.toBe(false);
  });

  it('rejects missing credentials without calling Cloudflare', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await expect(verifyTurnstile({ secret: '', token: 'token-value' })).resolves.toBe(false);
    await expect(verifyTurnstile({ secret: 'secret-key', token: '' })).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
