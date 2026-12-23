import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { account, user, verification } from '@/server/db/auth-schema';
import { apiTokens, feedTokens, pushSubscriptions, sourceSuggestions, sources, subscriptions } from '@/server/db/schema';
import { verifyPassword } from 'better-auth/crypto';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import {
  countAdmins,
  createUserByAdmin,
  deleteSelfAccount,
  deleteUserByAdmin,
  setUserBannedByAdmin,
  setUserRoleByAdmin,
  updateUserProfileByAdmin,
} from './admin';

async function makeUser(role: 'user' | 'admin') {
  const id = randomUUID();
  await db.insert(user).values({
    id,
    name: role,
    email: `${role}-${id}@example.test`,
    emailVerified: true,
    role,
  });
  return id;
}

describe('admin role management', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('lets an admin promote a user', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('user');
    await setUserRoleByAdmin(admin, target, 'admin');
    const [row] = await db.select().from(user).where(eq(user.id, target));
    expect(row.role).toBe('admin');
    expect(await countAdmins()).toBe(2);
  });

  it('rejects a non-admin actor', async () => {
    const actor = await makeUser('user');
    const target = await makeUser('user');
    await expect(setUserRoleByAdmin(actor, target, 'admin')).rejects.toThrow('forbidden');
  });

  it('rejects demoting the last admin', async () => {
    const admin = await makeUser('admin');
    await expect(setUserRoleByAdmin(admin, admin, 'user')).rejects.toThrow('last_admin');
  });

  it('allows demoting one of two admins', async () => {
    const admin = await makeUser('admin');
    const other = await makeUser('admin');
    await setUserRoleByAdmin(admin, other, 'user');
    expect(await countAdmins()).toBe(1);
  });

  it('rejects a missing target', async () => {
    const admin = await makeUser('admin');
    await expect(setUserRoleByAdmin(admin, randomUUID(), 'user')).rejects.toThrow('not_found');
  });

  it('never leaves zero admins when two demotions race', async () => {
    const a = await makeUser('admin');
    const b = await makeUser('admin');
    const results = await Promise.allSettled([
      setUserRoleByAdmin(a, b, 'user'),
      setUserRoleByAdmin(b, a, 'user'),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    // The loser sees either the last-admin rule or that its actor was already demoted.
    expect(String(rejected[0]!.reason?.message ?? rejected[0]!.reason)).toMatch(/last_admin|forbidden/);
    expect(await countAdmins()).toBe(1);
  });

  it('blocks banning the last active admin and blocks demoting the sole active admin when another admin is banned', async () => {
    const a1 = await makeUser('admin');
    const a2 = await makeUser('admin');
    await setUserBannedByAdmin(a1, a2, true);
    expect(await countAdmins()).toBe(1);
    await expect(setUserRoleByAdmin(a1, a1, 'user')).rejects.toThrow('last_admin');
    await expect(setUserBannedByAdmin(a2, a1, true)).rejects.toThrow('forbidden');
    await expect(setUserBannedByAdmin(a1, a1, true)).rejects.toThrow('self');

    const a3 = await makeUser('admin');
    await deleteUserByAdmin(a1, a2);
    const race = await Promise.allSettled([setUserBannedByAdmin(a1, a3, true), setUserBannedByAdmin(a3, a1, true)]);
    expect(race.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(race.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(await countAdmins()).toBe(1);
  });
});

describe('admin user creation', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  it('creates a verified credential user and rejects duplicate emails', async () => {
    const admin = await makeUser('admin');
    const result = await createUserByAdmin(admin, {
      name: 'New Person',
      email: 'New.Person@example.test',
      password: 'password123',
      role: 'user',
    });
    expect('ok' in result).toBe(true);
    if (!('ok' in result)) return;
    const [created] = await db.select().from(user).where(eq(user.id, result.id));
    expect(created).toMatchObject({ name: 'New Person', email: 'new.person@example.test', emailVerified: true, role: 'user' });
    const [cred] = await db.select().from(account).where(eq(account.userId, result.id));
    expect(cred?.providerId).toBe('credential');
    expect(cred?.password).toBeTruthy();
    expect(await verifyPassword({ hash: cred!.password!, password: 'password123' })).toBe(true);
    const duplicate = await createUserByAdmin(admin, {
      name: 'Other',
      email: 'new.person@example.test',
      password: 'password123',
      role: 'user',
    });
    expect(duplicate).toEqual({ error: 'duplicate_email' });
  });
  it('rejects a non-admin actor and invalid input', async () => {
    const actor = await makeUser('user');
    const admin = await makeUser('admin');
    expect(
      await createUserByAdmin(actor, { name: 'X', email: 'x@example.test', password: 'password123', role: 'user' }),
    ).toEqual({ error: 'forbidden' });
    expect(
      await createUserByAdmin(admin, { name: 'X', email: 'x@example.test', password: 'short', role: 'user' }),
    ).toEqual({ error: 'invalid_input' });
  });

  it('cascades user deletion to suggestions/tokens/subscriptions and nulls reviewedBy when deleting reviewer', async () => {
    const admin = await makeUser('admin');
    const reviewer = await makeUser('admin');
    const target = await makeUser('user');
    const survivor = await makeUser('user');
    const [targetRow] = await db.select().from(user).where(eq(user.id, target));
    const [src] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();

    await db.insert(subscriptions).values({ userId: target, sourceId: src!.id });
    await db.insert(apiTokens).values({ userId: target, name: 'T', tokenHash: 'hash-u', prefix: 'p', scopes: ['read:me'] });
    await db.insert(feedTokens).values({ userId: target, version: 0 });
    await db.insert(pushSubscriptions).values({ userId: target, endpoint: 'https://example.com/p', p256dh: 'p', auth: 'a' });
    await db.insert(verification).values({
      id: randomUUID(),
      identifier: targetRow!.email,
      value: 'tok',
      expiresAt: new Date(Date.now() + 60_000),
    });
    await db.insert(sourceSuggestions).values({
      userId: target,
      name: 'Target Feed',
      url: 'https://target.example/rss',
      status: 'pending',
    });
    const [reviewed] = await db
      .insert(sourceSuggestions)
      .values({
        userId: survivor,
        name: 'Survivor Feed',
        url: 'https://survivor.example/rss',
        status: 'done',
        reviewedBy: reviewer,
        reviewedAt: new Date(),
      })
      .returning();

    await deleteUserByAdmin(admin, target);
    expect(await db.select().from(sourceSuggestions).where(eq(sourceSuggestions.userId, target))).toHaveLength(0);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.userId, target))).toHaveLength(0);
    expect(await db.select().from(apiTokens).where(eq(apiTokens.userId, target))).toHaveLength(0);
    expect(await db.select().from(feedTokens).where(eq(feedTokens.userId, target))).toHaveLength(0);
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, target))).toHaveLength(0);
    expect(await db.select().from(verification).where(eq(verification.identifier, targetRow!.email))).toHaveLength(0);

    await deleteUserByAdmin(admin, reviewer);
    const [afterReviewerDelete] = await db
      .select()
      .from(sourceSuggestions)
      .where(eq(sourceSuggestions.id, reviewed!.id));
    expect(afterReviewerDelete?.reviewedBy).toBeNull();
  });

  it('updates a user display name and image when called by an active admin', async () => {
    const admin = await makeUser('admin');
    const member = await makeUser('user');

    const ok = await updateUserProfileByAdmin(admin, member, {
      name: '  Updated Name  ',
      image: '/api/avatar/member?v=1',
    });
    expect(ok).toEqual({ ok: true });
    const [row] = await db.select().from(user).where(eq(user.id, member));
    expect(row?.name).toBe('Updated Name');
    expect(row?.image).toBe('/api/avatar/member?v=1');

    expect(await updateUserProfileByAdmin(admin, member, { name: '   ' })).toEqual({ error: 'invalid_input' });
    expect(await updateUserProfileByAdmin(member, admin, { name: 'Nope' })).toEqual({ error: 'forbidden' });
    expect(await updateUserProfileByAdmin(admin, 'missing-id', { name: 'Ghost' })).toEqual({ error: 'not_found' });
  });
});

describe('self-service account deletion', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('deletes a normal user and cascades their subscriptions', async () => {
    const target = await makeUser('user');
    const [src] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();
    await db.insert(subscriptions).values({ userId: target, sourceId: src!.id });
    await db.insert(apiTokens).values({ userId: target, name: 'T', tokenHash: 'h', prefix: 'p', scopes: ['read:me'] });
    await db.insert(feedTokens).values({ userId: target, version: 0 });
    await db.insert(pushSubscriptions).values({ userId: target, endpoint: 'https://example.com/p', p256dh: 'p', auth: 'a' });

    await deleteSelfAccount(target);

    expect(await db.select().from(user).where(eq(user.id, target))).toHaveLength(0);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.userId, target))).toHaveLength(0);
    expect(await db.select().from(apiTokens).where(eq(apiTokens.userId, target))).toHaveLength(0);
    expect(await db.select().from(feedTokens).where(eq(feedTokens.userId, target))).toHaveLength(0);
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, target))).toHaveLength(0);
  });

  it('refuses to delete the sole admin', async () => {
    const admin = await makeUser('admin');
    await expect(deleteSelfAccount(admin)).rejects.toThrow('last_admin');
    expect(await db.select().from(user).where(eq(user.id, admin))).toHaveLength(1);
    expect(await countAdmins()).toBe(1);
  });

  it('allows one of two admins to self-delete', async () => {
    const a = await makeUser('admin');
    const b = await makeUser('admin');
    await deleteSelfAccount(a);
    expect(await db.select().from(user).where(eq(user.id, a))).toHaveLength(0);
    expect(await db.select().from(user).where(eq(user.id, b))).toHaveLength(1);
    expect(await countAdmins()).toBe(1);
  });

  it('never leaves zero admins when two final admins self-delete concurrently', async () => {
    const a = await makeUser('admin');
    const b = await makeUser('admin');
    // Start both attempts behind one barrier so they race for the advisory lock.
    let go!: () => void;
    const gate = new Promise<void>((resolve) => {
      go = resolve;
    });
    const p1 = gate.then(() => deleteSelfAccount(a));
    const p2 = gate.then(() => deleteSelfAccount(b));
    go();
    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0]!.reason?.message ?? rejected[0]!.reason)).toMatch(/last_admin/);
    expect(await countAdmins()).toBe(1);
  });
});
