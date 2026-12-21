import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/server/db';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { getFeedToken, regenerateFeedToken, resolveFeedToken } from './tokens';

describe('feed tokens', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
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

  it('rejects garbage, tampered and empty tokens', async () => {
    const token = await getFeedToken('user-1');
    expect(await resolveFeedToken('')).toBeNull();
    expect(await resolveFeedToken('garbage')).toBeNull();
    expect(await resolveFeedToken('kf_user-1_bad')).toBeNull();
    expect(await resolveFeedToken(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'))).toBeNull();
    expect(await resolveFeedToken('kf_user-2_' + token.split('_')[2])).toBeNull();
  });
});
