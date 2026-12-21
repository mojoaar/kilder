import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { countAdmins, setUserRoleByAdmin } from './admin';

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
});
