import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { account, user } from '@/server/db/auth-schema';
import { verifyPassword } from 'better-auth/crypto';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { countAdmins, createUserByAdmin, deleteUserByAdmin, setUserBannedByAdmin, setUserRoleByAdmin } from './admin';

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
});
