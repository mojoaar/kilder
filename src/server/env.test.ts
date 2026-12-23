import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const BASE: Record<string, string | undefined> = {
  DATABASE_URL: 'postgres://kilder:kilder@127.0.0.1:5432/kilder',
  BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
  APP_URL: 'https://kilder.example',
};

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

  it('defaults TRUSTED_PROXY_IPS to an empty list when missing or blank', () => {
    expect(parseEnv(BASE).TRUSTED_PROXY_IPS).toEqual([]);
    expect(parseEnv({ ...BASE, TRUSTED_PROXY_IPS: '' }).TRUSTED_PROXY_IPS).toEqual([]);
    expect(parseEnv({ ...BASE, TRUSTED_PROXY_IPS: '   ' }).TRUSTED_PROXY_IPS).toEqual([]);
  });

  it('parses a concrete TRUSTED_PROXY_IPS list', () => {
    expect(parseEnv({ ...BASE, TRUSTED_PROXY_IPS: '10.0.0.1, 172.16.0.0/12' }).TRUSTED_PROXY_IPS).toEqual([
      '10.0.0.1',
      '172.16.0.0/12',
    ]);
  });

  it('rejects garbage TRUSTED_PROXY_IPS CIDRs', () => {
    expect(() => parseEnv({ ...BASE, TRUSTED_PROXY_IPS: '10.0.0.0/99' })).toThrow();
    expect(() => parseEnv({ ...BASE, TRUSTED_PROXY_IPS: 'not-an-ip' })).toThrow();
  });
});
