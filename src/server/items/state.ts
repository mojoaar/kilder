import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { db } from '../db';
import { items, subscriptions, userItemStates } from '../db/schema';

export type ItemStateResult = { ok: true; saved: boolean; read: boolean } | { error: 'not_found' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StatePatch = { saved?: boolean; read?: boolean };

export async function setItemState(
  userId: string,
  itemId: string,
  patch: StatePatch,
): Promise<ItemStateResult> {
  if (!UUID_RE.test(itemId)) return { error: 'not_found' };

  return db.transaction(async (tx) => {
    // Authorize once: the item must be reachable via a current subscription OR an
    // already-saved row (so a bookmark survives unsubscribe and can be unsaved).
    const [authorized] = await tx
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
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
          eq(items.id, itemId),
          sql`(${subscriptions.sourceId} is not null or ${userItemStates.savedAt} is not null)`,
        ),
      );

    if (!authorized) return { error: 'not_found' };

    // An empty patch reports current state without writing anything.
    if (patch.saved === undefined && patch.read === undefined) {
      return { ok: true, saved: Boolean(authorized.savedAt), read: Boolean(authorized.readAt) };
    }

    const now = new Date();
    const values: typeof userItemStates.$inferInsert = { userId, itemId };
    const set: { savedAt?: SQL | Date | null; readAt?: SQL | Date | null } = {};

    // Compute each supplied field from the database-conflicting row, so one patch
    // never carries a stale value for the other field into a concurrent write.
    if (patch.saved !== undefined) {
      values.savedAt = patch.saved ? now : null;
      set.savedAt = patch.saved
        ? sql`coalesce(${userItemStates.savedAt}, excluded.saved_at)`
        : null;
    }
    if (patch.read !== undefined) {
      values.readAt = patch.read ? now : null;
      set.readAt = patch.read
        ? sql`coalesce(${userItemStates.readAt}, excluded.read_at)`
        : null;
    }

    const [row] = await tx
      .insert(userItemStates)
      .values(values)
      .onConflictDoUpdate({ target: [userItemStates.userId, userItemStates.itemId], set })
      .returning({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt });

    if (!row.savedAt && !row.readAt) {
      // The upsert already holds this row's lock until commit, so deleting now
      // cannot erase a later operation that is still waiting on it.
      await tx
        .delete(userItemStates)
        .where(and(eq(userItemStates.userId, userId), eq(userItemStates.itemId, itemId)));
      return { ok: true, saved: false, read: false };
    }

    return { ok: true, saved: Boolean(row.savedAt), read: Boolean(row.readAt) };
  });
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
