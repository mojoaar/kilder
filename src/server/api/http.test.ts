import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { latestMail, mailUrl } from '@/test/mail';
import { getAuth } from '@/server/auth/auth';
import { GET as meRoute } from '@/app/api/v1/me/route';
import { createApiToken, SCOPES } from './token';
import { resetRateLimits } from './rate-limit';
import { ApiError, authenticateApi, errorResponse, jsonResponse } from './http';
import { resetEnv } from '@/server/env';

const APP = 'http://localhost:3000';
const MAIL_DIR = path.resolve(process.env.MAIL_DIR ?? 'tmp/test-mail');

function authed(raw: string) {
  return new Request('http://localhost/api/v1/me', { headers: { Authorization: `Bearer ${raw}` } });
}

async function signUpVerified(email: string): Promise<string> {
  const signup = await getAuth().handler(
    new Request(new URL('/api/auth/sign-up/email', APP), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: APP },
      body: JSON.stringify({ name: 'Native User', email, password: 'password123' }),
    }),
  );
  expect(signup.status).toBe(200);
  const url = new URL(mailUrl(latestMail(MAIL_DIR), '/api/auth/verify-email'));
  const verified = await getAuth().handler(new Request(url, { headers: { origin: APP } }));
  expect([200, 302]).toContain(verified.status);
  const signin = await getAuth().handler(
    new Request(new URL('/api/auth/sign-in/email', APP), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: APP },
      body: JSON.stringify({ email, password: 'password123' }),
    }),
  );
  expect(signin.status).toBe(200);
  const token = signin.headers.get('set-auth-token');
  expect(token).toBeTruthy();
  return token!;
}

describe('http helpers', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await db.insert(user).values({ id: 'user-1', name: 'Test', email: 'http@example.test' });
    await resetRateLimits();
    rmSync(MAIL_DIR, { recursive: true, force: true });
  });
  afterAll(async () => {
    await closeDb();
  });

  it('errorResponse maps ApiError to its status and shape', async () => {
    const res = errorResponse(new ApiError(403, 'x', 'y'));
    expect(res.status).toBe(403);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ error: { code: 'x', message: 'y' } });
  });

  it('errorResponse maps unknown errors to 500 internal_error', async () => {
    const res = errorResponse(new Error('secret detail'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: { code: 'internal_error', message: 'Internal server error' } });
  });

  it('jsonResponse sends no body for 204', async () => {
    const res = jsonResponse(null, { status: 204 });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('authenticateApi rejects missing and invalid tokens with 401', async () => {
    await expect(authenticateApi(new Request('http://localhost/'))).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
    await expect(authenticateApi(authed('kilder_pat_bad'))).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
  });

  it('rate limits repeated invalid token attempts against the shared direct bucket', async () => {
    const bad = (n: number) =>
      new Request('http://localhost/api/v1/me', {
        headers: {
          Authorization: 'Bearer kilder_pat_bad',
          'x-forwarded-for': `203.0.113.${(n % 5) + 1}`,
          'x-kilder-client-ip': `198.51.100.${(n % 5) + 1}`,
        },
      });
    for (let n = 0; n < 30; n++) {
      await expect(authenticateApi(bad(n))).rejects.toMatchObject({ status: 401 });
    }
    await expect(authenticateApi(bad(99))).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
  });

  it('distinguishes invalid-token clients behind a configured trusted proxy', async () => {
    const previous = process.env.TRUSTED_PROXY_IPS;
    process.env.TRUSTED_PROXY_IPS = '10.0.0.0/8';
    resetEnv();
    try {
      const bad = (ip: string) =>
        new Request('http://localhost/api/v1/me', {
          headers: { Authorization: 'Bearer kilder_pat_bad', 'x-forwarded-for': `${ip}, 10.0.0.1` },
        });
      for (let n = 0; n < 30; n++) {
        await expect(authenticateApi(bad('203.0.113.9'))).rejects.toMatchObject({ status: 401 });
      }
      await expect(authenticateApi(bad('203.0.113.9'))).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
      await expect(authenticateApi(bad('203.0.113.10'))).rejects.toMatchObject({ status: 401 });
    } finally {
      if (previous === undefined) delete process.env.TRUSTED_PROXY_IPS;
      else process.env.TRUSTED_PROXY_IPS = previous;
      resetEnv();
    }
  });

  it('keeps valid token rate limits keyed by token, not IP', async () => {
    const first = await createApiToken('user-1', 'First', ['read:me']);
    const second = await createApiToken('user-1', 'Second', ['read:me']);
    for (let n = 0; n < 60; n++) {
      await authenticateApi(authed(first.raw), 'read:me');
    }
    // First token is exhausted...
    await expect(authenticateApi(authed(first.raw), 'read:me')).rejects.toMatchObject({ status: 429 });
    // ...but a different token from the same client IP is untouched.
    const ok = await authenticateApi(authed(second.raw), 'read:me');
    expect(ok.rateLimit.allowed).toBe(true);
  });

  it('authenticateApi enforces scopes with 403', async () => {
    const token = await createApiToken('user-1', 'Test', ['read:me']);
    const identity = await authenticateApi(authed(token.raw), 'read:me');
    expect(identity).toMatchObject({ userId: 'user-1', tokenId: token.id, scopes: ['read:me'] });
    expect(identity.rateLimit.allowed).toBe(true);
    await expect(authenticateApi(authed(token.raw), 'read:items')).rejects.toMatchObject({
      status: 403,
      code: 'insufficient_scope',
    });
  });

  it('authenticateApi accepts a native session bearer token on GET /api/v1/me', async () => {
    const token = await signUpVerified('native@example.test');
    const [row] = await db.select().from(user).where(eq(user.email, 'native@example.test'));
    const res = await meRoute(authed(token));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: row!.id, email: 'native@example.test' });

    const identity = await authenticateApi(authed(token));
    expect(identity.userId).toBe(row!.id);
    expect(identity.tokenId).toMatch(/^session:/);
    expect(identity.scopes).toEqual([...SCOPES]);
  });

  it('authenticateApi rejects a bogus bearer token with 401', async () => {
    const res = await meRoute(authed('not-a-valid-session-token'));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('authenticateApi rejects a banned session user with 401', async () => {
    const token = await signUpVerified('banned@example.test');
    await db.update(user).set({ banned: true }).where(eq(user.email, 'banned@example.test'));
    const res = await meRoute(authed(token));
    expect(res.status).toBe(401);
  });

  it('authenticateApi rejects a deleted session user with 401', async () => {
    const token = await signUpVerified('deleted@example.test');
    await db.delete(user).where(eq(user.email, 'deleted@example.test'));
    const res = await meRoute(authed(token));
    expect(res.status).toBe(401);
  });

  it('authenticateApi rate limits with 429 and Retry-After', async () => {
    const token = await createApiToken('user-1', 'Test', ['read:me']);
    for (let i = 0; i < 60; i++) await authenticateApi(authed(token.raw), 'read:me');
    let caught: unknown;
    try {
      await authenticateApi(authed(token.raw), 'read:me');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({ status: 429, code: 'rate_limited' });
    const res = errorResponse(caught);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBeTruthy();
    expect(res.headers.get('X-RateLimit-Limit')).toBe('60');
    expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');
  });
});
