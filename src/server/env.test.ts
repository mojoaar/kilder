import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

describe('parseEnv', () => {
  it('accepts blank optional variables from .env.example without failing validation', () => {
    const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
    const raw: Record<string, string | undefined> = {};
    for (const line of example.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx === -1) continue;
      raw[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
    }
    raw.DATABASE_URL = 'postgres://kilder:kilder@127.0.0.1:5432/kilder';
    raw.BETTER_AUTH_SECRET = '0123456789abcdef0123456789abcdef';
    raw.APP_URL = 'https://kilder.example';
    raw.METRICS_TOKEN = '';
    raw.ADMIN_EMAIL = '';
    raw.UMAMI_SCRIPT_URL = '';

    const parsed = parseEnv(raw);
    expect(parsed.METRICS_TOKEN).toBeUndefined();
    expect(parsed.ADMIN_EMAIL).toBeUndefined();
    expect(parsed.UMAMI_SCRIPT_URL).toBeUndefined();
  });
});
