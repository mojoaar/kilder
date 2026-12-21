import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp';

describe('contentSecurityPolicy', () => {
  it('uses the nonce with strict-dynamic in production', () => {
    const csp = contentSecurityPolicy('abc', true);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain('upgrade-insecure-requests');
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('allows unsafe-eval in development', () => {
    expect(contentSecurityPolicy('abc', false)).toContain("'unsafe-eval'");
  });
});
