import { count, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { session, user } from '../db/auth-schema';
import { apiTokens, feedTokens, pushSubscriptions, subscriptions, type Role } from '../db/schema';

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
  if (!actor || actor.role !== 'admin') throw new Error('forbidden');
}

async function requireTarget(tx: Tx, targetUserId: string) {
  const [target] = await tx.select().from(user).where(eq(user.id, targetUserId));
  if (!target) throw new Error('not_found');
  return target;
}

async function assertNotLastAdmin(tx: Tx, target: { role: string | null }): Promise<void> {
  if (target.role !== 'admin') return;
  const [row] = await tx.select({ value: count() }).from(user).where(eq(user.role, 'admin'));
  if (Number(row?.value ?? 0) <= 1) throw new Error('last_admin');
}

export async function countAdmins(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(user).where(eq(user.role, 'admin'));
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
    if (banned) await tx.delete(session).where(eq(session.userId, targetUserId));
  });
}

export async function revokeUserSessions(targetUserId: string): Promise<void> {
  await db.delete(session).where(eq(session.userId, targetUserId));
}

/** Deletes the user row plus application data owned by the user id. */
export async function deleteUserData(tx: Tx, userId: string): Promise<void> {
  await tx.delete(subscriptions).where(eq(subscriptions.userId, userId));
  await tx.delete(apiTokens).where(eq(apiTokens.userId, userId));
  await tx.delete(feedTokens).where(eq(feedTokens.userId, userId));
  await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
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
