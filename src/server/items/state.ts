import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db';
import { items, subscriptions, userItemStates } from '../db/schema';

export type ItemStateResult = { ok: true; saved: boolean; read: boolean } | { error: 'not_found' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function setItemState(
  userId: string,
  itemId: string,
  patch: { saved?: boolean; read?: boolean },
): Promise<ItemStateResult> {
  if (!UUID_RE.test(itemId)) return { error: 'not_found' };

  const [existingState] = await db
    .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
    .from(userItemStates)
    .where(and(eq(userItemStates.userId, userId), eq(userItemStates.itemId, itemId)));

  // Item must be accessible via a current subscription OR already saved by this user (e.g. unsaving after unsubscribe).
  const [accessible] = await db
    .select({ id: items.id })
    .from(items)
    .leftJoin(
      subscriptions,
      and(eq(subscriptions.sourceId, items.sourceId), eq(subscriptions.userId, userId)),
    )
    .where(eq(items.id, itemId))
    .then((rows) => rows.filter((r) => Boolean(r.id) && Boolean(existingState?.savedAt || rows.length > 0)));

  if (!accessible) return { error: 'not_found' };

  if (!existingState?.savedAt) {
    const [sub] = await db
      .select({ sourceId: subscriptions.sourceId })
      .from(items)
      .innerJoin(
        subscriptions,
        and(eq(subscriptions.sourceId, items.sourceId), eq(subscriptions.userId, userId)),
      )
      .where(eq(items.id, itemId));
    if (!sub) return { error: 'not_found' };
  }

  const now = new Date();
  const nextSavedAt =
    patch.saved === undefined ? (existingState?.savedAt ?? null) : patch.saved ? (existingState?.savedAt ?? now) : null;
  const nextReadAt =
    patch.read === undefined ? (existingState?.readAt ?? null) : patch.read ? (existingState?.readAt ?? now) : null;

  if (!nextSavedAt && !nextReadAt) {
    await db
      .delete(userItemStates)
      .where(and(eq(userItemStates.userId, userId), eq(userItemStates.itemId, itemId)));
    return { ok: true, saved: false, read: false };
  }

  await db
    .insert(userItemStates)
    .values({ userId, itemId, savedAt: nextSavedAt, readAt: nextReadAt })
    .onConflictDoUpdate({
      target: [userItemStates.userId, userItemStates.itemId],
      set: { savedAt: nextSavedAt, readAt: nextReadAt },
    });

  return { ok: true, saved: Boolean(nextSavedAt), read: Boolean(nextReadAt) };
}

export async function markItemsRead(userId: string, itemIds: string[]): Promise<number> {
  const validIds = Array.from(new Set(itemIds.filter((id) => UUID_RE.test(id)))).slice(0, 200);
  if (validIds.length === 0) return 0;

  const accessible = await db
    .select({ id: items.id })
    .from(items)
    .leftJoin(
      subscriptions,
      and(eq(subscriptions.sourceId, items.sourceId), eq(subscriptions.userId, userId)),
    )
    .leftJoin(
      userItemStates,
      and(eq(userItemStates.itemId, items.id), eq(userItemStates.userId, userId)),
    )
    .where(
      and(
        inArray(items.id, validIds),
        sql`(${subscriptions.sourceId} is not null or ${userItemStates.savedAt} is not null)`,
      ),
    );

  if (accessible.length === 0) return 0;
  const now = new Date();
  await db
    .insert(userItemStates)
    .values(accessible.map((row) => ({ userId, itemId: row.id, readAt: now })))
    .onConflictDoUpdate({
      target: [userItemStates.userId, userItemStates.itemId],
      set: { readAt: sql`coalesce(${userItemStates.readAt}, excluded.read_at)` },
    });
  return accessible.length;
}
