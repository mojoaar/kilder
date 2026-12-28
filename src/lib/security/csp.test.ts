import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp';

describe('contentSecurityPolicy', () => {
  it('uses the nonce with strict-dynamic in production', () => {
    const csp = contentSecurityPolicy('abc', true);
    expect(csp).toContain(
      "script-src 'self' 'nonce-abc' 'strict-dynamic' https://challenges.cloudflare.com",
    );
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain('upgrade-insecure-requests');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com");
  });

  it('restricts images to self and connect-src to self plus configured origins', () => {
    const csp = contentSecurityPolicy('abc', true, { connectOrigins: ['https://umami.example.com'] });
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).not.toContain('img-src \'self\' data: blob: https:');
    expect(csp).toContain(
      "connect-src 'self' https://umami.example.com https://challenges.cloudflare.com",
    );
    expect(contentSecurityPolicy('abc', true)).toContain(
      "connect-src 'self' https://challenges.cloudflare.com;",
    );
  });

  it('allows unsafe-eval in development', () => {
    expect(contentSecurityPolicy('abc', false)).toContain("'unsafe-eval'");
  });
});
