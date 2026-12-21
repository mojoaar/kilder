import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const base = {
  DATABASE_URL: 'postgres://x',
  BETTER_AUTH_SECRET: 's'.repeat(32),
  APP_URL: 'http://localhost:3000',
};

describe('parseEnv', () => {
  it('defaults transport to file without a Resend key', () => {
    const e = parseEnv({ ...base, NODE_ENV: 'test' });
    expect(e.EMAIL_TRANSPORT).toBe('file');
    expect(e.EMAIL_FROM).toBe('Kilder <noreply@localhost>');
    expect(e.MEDIA_DIR).toBe('./data/media');
  });

  it('uses resend transport when a key is set and no transport given', () => {
    const e = parseEnv({ ...base, RESEND_API_KEY: 're_123' });
    expect(e.EMAIL_TRANSPORT).toBe('resend');
  });

  it('rejects a short secret and a bad APP_URL', () => {
    expect(() => parseEnv({ ...base, BETTER_AUTH_SECRET: 'short' })).toThrow();
    expect(() => parseEnv({ ...base, APP_URL: 'not-a-url' })).toThrow();
  });
});
