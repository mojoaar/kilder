import { count, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { user } from '../db/auth-schema';
import type { Role } from '../db/schema';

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
  await db.transaction(async (tx) => {
    // Serialize role changes so two concurrent demotions cannot both see two admins.
    await tx.execute(sql`select pg_advisory_xact_lock(724311)`);
    const [actor] = await tx.select().from(user).where(eq(user.id, actorUserId));
    if (!actor || actor.role !== 'admin') throw new Error('forbidden');
    const [target] = await tx.select().from(user).where(eq(user.id, targetUserId));
    if (!target) throw new Error('not_found');
    if (target.role === 'admin' && role !== 'admin') {
      const [row] = await tx.select({ value: count() }).from(user).where(eq(user.role, 'admin'));
      if (Number(row?.value ?? 0) <= 1) throw new Error('last_admin');
    }
    await tx.update(user).set({ role, updatedAt: new Date() }).where(eq(user.id, targetUserId));
  });
}
