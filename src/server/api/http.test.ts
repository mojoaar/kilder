import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { createApiToken } from './token';
import { resetRateLimits } from './rate-limit';
import { ApiError, authenticateApi, errorResponse, jsonResponse } from './http';

function authed(raw: string) {
  return new Request('http://localhost/api/v1/me', { headers: { Authorization: `Bearer ${raw}` } });
}

describe('http helpers', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await db.insert(user).values({ id: 'user-1', name: 'Test', email: 'http@example.test' });
    await resetRateLimits();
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

  it('rate limits repeated invalid token attempts per IP', async () => {
    const bad = (ip: string) =>
      new Request('http://localhost/api/v1/me', {
        headers: { Authorization: 'Bearer kilder_pat_bad', 'x-forwarded-for': ip },
      });
    for (let i = 0; i < 30; i++) {
      await expect(authenticateApi(bad('203.0.113.9'))).rejects.toMatchObject({ status: 401 });
    }
    await expect(authenticateApi(bad('203.0.113.9'))).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
    await expect(authenticateApi(bad('203.0.113.10'))).rejects.toMatchObject({ status: 401 });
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
