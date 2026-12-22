import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { apiTokens, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import {
  TOKEN_PREFIX,
  createApiToken,
  hashToken,
  listApiTokens,
  resolveApiToken,
  revokeApiToken,
} from './token';

async function makeUser(id: string, extra: Partial<typeof user.$inferInsert> = {}) {
  await db.insert(user).values({ id, name: id, email: `${id}@example.test`, role: 'user', ...extra });
}

describe('api tokens', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('creates a prefixed token and stores only its hash', async () => {
    await makeUser('user-1');
    const created = await createApiToken('user-1', 'Kinfolk', ['read:items', 'read:me']);
    expect(created.raw.startsWith(TOKEN_PREFIX)).toBe(true);
    expect(created.prefix).toBe(created.raw.slice(0, 16));
    const [row] = await db.select().from(apiTokens).where(eq(apiTokens.id, created.id));
    expect(row!.tokenHash).toBe(hashToken(created.raw));
    expect(row!.tokenHash).not.toBe(created.raw);
    expect(row!.scopes).toEqual(['read:items', 'read:me']);
  });

  it('lists tokens without hashes and resolves valid tokens', async () => {
    await makeUser('user-1');
    const created = await createApiToken('user-1', 'Kinfolk', ['read:me']);
    const list = await listApiTokens('user-1');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: created.id, name: 'Kinfolk', prefix: created.prefix, revokedAt: null });
    expect(JSON.stringify(list)).not.toContain(hashToken(created.raw));

    const resolved = await resolveApiToken(created.raw);
    expect(resolved).toEqual({ tokenId: created.id, userId: 'user-1', scopes: ['read:me'] });
  });

  it('rejects unknown and revoked tokens', async () => {
    await makeUser('user-1');
    const created = await createApiToken('user-1', 'Kinfolk', ['read:me']);
    expect(await resolveApiToken('kilder_pat_nope')).toBeNull();
    expect(await resolveApiToken('')).toBeNull();
    expect(await revokeApiToken('someone-else', created.id)).toBe(false);
    expect(await revokeApiToken('user-1', created.id)).toBe(true);
    expect(await resolveApiToken(created.raw)).toBeNull();
    expect((await listApiTokens('user-1'))[0]!.revokedAt).toBeInstanceOf(Date);
  });

  it('rejects tokens of deleted or banned users', async () => {
    await makeUser('user-1');
    const created = await createApiToken('user-1', 'Kinfolk', ['read:me']);
    await db.update(user).set({ banned: true }).where(eq(user.id, 'user-1'));
    expect(await resolveApiToken(created.raw)).toBeNull();
    await db.delete(user).where(eq(user.id, 'user-1'));
    expect(await resolveApiToken(created.raw)).toBeNull();
  });

  it('updates lastUsedAt at most once per minute', async () => {
    await makeUser('user-1');
    const created = await createApiToken('user-1', 'Kinfolk', ['read:me']);
    await resolveApiToken(created.raw);
    const [first] = await db.select().from(apiTokens).where(eq(apiTokens.id, created.id));
    expect(first!.lastUsedAt).toBeInstanceOf(Date);

    const old = new Date(Date.now() - 5 * 60_000);
    await db.update(apiTokens).set({ lastUsedAt: old }).where(eq(apiTokens.id, created.id));
    await resolveApiToken(created.raw);
    const [second] = await db.select().from(apiTokens).where(eq(apiTokens.id, created.id));
    expect(second!.lastUsedAt!.getTime()).toBeGreaterThan(old.getTime());
    const stamp = second!.lastUsedAt!.getTime();
    await resolveApiToken(created.raw);
    const [third] = await db.select().from(apiTokens).where(eq(apiTokens.id, created.id));
    expect(third!.lastUsedAt!.getTime()).toBe(stamp);
  });
});
