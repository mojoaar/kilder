import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { account, session, user, verification } from '../db/auth-schema';
import { pushSubscriptions, type Role } from '../db/schema';
import { activeUserWhere, isUserBanned } from './ban';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function withAdminLock<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // Serialize role/ban/delete changes so the last-admin rule cannot be raced.
    await tx.execute(sql`select pg_advisory_xact_lock(724311)`);
    return fn(tx);
  });
}

async function requireAdminActor(tx: Tx, actorUserId: string): Promise<void> {
  const [actor] = await tx.select().from(user).where(eq(user.id, actorUserId));
  if (!actor || actor.role !== 'admin' || isUserBanned(actor)) throw new Error('forbidden');
}

async function requireTarget(tx: Tx, targetUserId: string) {
  const [target] = await tx.select().from(user).where(eq(user.id, targetUserId));
  if (!target) throw new Error('not_found');
  return target;
}

async function assertNotLastAdmin(
  tx: Tx,
  target: { role: string | null; banned: boolean | null; banExpires: Date | null },
): Promise<void> {
  if (target.role !== 'admin' || isUserBanned(target)) return;
  const [row] = await tx
    .select({ value: count() })
    .from(user)
    .where(and(eq(user.role, 'admin'), activeUserWhere()));
  if (Number(row?.value ?? 0) <= 1) throw new Error('last_admin');
}

export async function countAdmins(): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(user)
    .where(and(eq(user.role, 'admin'), activeUserWhere()));
  return Number(row?.value ?? 0);
}

/** Admin-only role change; refuses to remove the final admin. */
export async function setUserRoleByAdmin(
  actorUserId: string,
  targetUserId: string,
  role: Role,
): Promise<void> {
  await withAdminLock(async (tx) => {
    await requireAdminActor(tx, actorUserId);
    const target = await requireTarget(tx, targetUserId);
    if (role !== 'admin') await assertNotLastAdmin(tx, target);
    await tx.update(user).set({ role, updatedAt: new Date() }).where(eq(user.id, targetUserId));
  });
}

/** Bans or unbans a user; banning also drops their sessions. */
export async function setUserBannedByAdmin(
  actorUserId: string,
  targetUserId: string,
  banned: boolean,
): Promise<void> {
  if (actorUserId === targetUserId) throw new Error('self');
  await withAdminLock(async (tx) => {
    await requireAdminActor(tx, actorUserId);
    const target = await requireTarget(tx, targetUserId);
    if (banned) await assertNotLastAdmin(tx, target);
    await tx
      .update(user)
      .set({
        banned,
        banReason: banned ? 'Banned by admin' : null,
        banExpires: null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, targetUserId));
    if (banned) {
      await tx.delete(session).where(eq(session.userId, targetUserId));
      await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, targetUserId));
    }
  });
}

export async function revokeUserSessions(targetUserId: string): Promise<void> {
  await db.delete(session).where(eq(session.userId, targetUserId));
}

/** Deletes the user row (cascading to user-owned rows) plus matching verification tokens. */
export async function deleteUserData(tx: Tx, userId: string): Promise<void> {
  const [target] = await tx.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (target?.email) {
    await tx.delete(verification).where(eq(verification.identifier, target.email));
  }
  await tx.delete(user).where(eq(user.id, userId));
}

export async function deleteUserByAdmin(actorUserId: string, targetUserId: string): Promise<void> {
  if (actorUserId === targetUserId) throw new Error('self');
  await withAdminLock(async (tx) => {
    await requireAdminActor(tx, actorUserId);
    const target = await requireTarget(tx, targetUserId);
    await assertNotLastAdmin(tx, target);
    await deleteUserData(tx, targetUserId);
  });
}

/** Self-service deletion; refuses to remove the final admin and needs no admin actor. */
export async function deleteSelfAccount(userId: string): Promise<void> {
  await withAdminLock(async (tx) => {
    const target = await requireTarget(tx, userId);
    await assertNotLastAdmin(tx, target);
    await deleteUserData(tx, userId);
  });
}

export type CreateUserInput = { name: string; email: string; password: string; role: Role };

/** Creates a verified email/password user and their credential account from the admin dashboard. */
export async function createUserByAdmin(
  actorUserId: string,
  input: CreateUserInput,
): Promise<{ ok: true; id: string } | { error: 'duplicate_email' | 'forbidden' | 'invalid_input' }> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const role = input.role;
  if (!name || name.length > 80 || !email || email.length > 200 || input.password.length < 8 || input.password.length > 128) {
    return { error: 'invalid_input' };
  }
  const password = await hashPassword(input.password);
  try {
    return await withAdminLock(async (tx) => {
    await requireAdminActor(tx, actorUserId);
    const [existing] = await tx
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${email}`)
      .limit(1);
    if (existing) return { error: 'duplicate_email' as const };
    const id = randomUUID();
    const now = new Date();
    await tx.insert(user).values({
      id,
      name,
      email,
      emailVerified: true,
      role,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: id,
      providerId: 'credential',
      userId: id,
      password,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true as const, id };
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'forbidden') return { error: 'forbidden' };
    throw error;
  }
}

export async function updateUserProfileByAdmin(
  actorUserId: string,
  targetUserId: string,
  patch: { name: string; image?: string | null },
): Promise<{ ok: true } | { error: 'invalid_input' | 'forbidden' | 'not_found' }> {
  const name = patch.name.trim();
  if (!name || name.length > 80) return { error: 'invalid_input' };
  try {
    return await withAdminLock(async (tx) => {
      await requireAdminActor(tx, actorUserId);
      await requireTarget(tx, targetUserId);
      const updates: { name: string; image?: string | null; updatedAt: Date } = {
        name,
        updatedAt: new Date(),
      };
      if (patch.image !== undefined) updates.image = patch.image;
      await tx.update(user).set(updates).where(eq(user.id, targetUserId));
      return { ok: true as const };
    });
  } catch (error) {
    if (error instanceof Error && (error.message === 'forbidden' || error.message === 'not_found')) {
      return { error: error.message };
    }
    throw error;
  }
}
