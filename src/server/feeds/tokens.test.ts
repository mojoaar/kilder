import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { getFeedToken, regenerateFeedToken, resolveFeedToken } from './tokens';

describe('feed tokens', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await db.insert(user).values({ id: 'user-1', name: 'User 1', email: 'u1@example.test' });
  });
  afterAll(async () => {
    await closeDb();
  });

  it('creates a stable token that resolves to the user', async () => {
    const token = await getFeedToken('user-1');
    expect(token.startsWith('kf_user-1_')).toBe(true);
    expect(await getFeedToken('user-1')).toBe(token);
    expect(await resolveFeedToken(token)).toBe('user-1');
  });

  it('regenerating invalidates the old token', async () => {
    const first = await getFeedToken('user-1');
    const second = await regenerateFeedToken('user-1');
    expect(second).not.toBe(first);
    expect(await resolveFeedToken(first)).toBeNull();
    expect(await resolveFeedToken(second)).toBe('user-1');
  });

  it('rejects tokens for banned or deleted users', async () => {
    const token = await getFeedToken('user-1');
    await db.update(user).set({ banned: true }).where(eq(user.id, 'user-1'));
    expect(await resolveFeedToken(token)).toBeNull();
    await db.delete(user).where(eq(user.id, 'user-1'));
    expect(await resolveFeedToken(token)).toBeNull();
  });

  it('rejects garbage, tampered and empty tokens', async () => {
    const token = await getFeedToken('user-1');
    expect(await resolveFeedToken('')).toBeNull();
    expect(await resolveFeedToken('garbage')).toBeNull();
    expect(await resolveFeedToken('kf_user-1_bad')).toBeNull();
    expect(await resolveFeedToken(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'))).toBeNull();
    expect(await resolveFeedToken('kf_user-2_' + token.split('_')[2])).toBeNull();
  });
});
