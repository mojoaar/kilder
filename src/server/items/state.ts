import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { db } from '../db';
import { items, subscriptions, userItemStates } from '../db/schema';

export type ItemStateResult = { ok: true; saved: boolean; read: boolean } | { error: 'not_found' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StatePatch = { saved?: boolean; read?: boolean };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Item ids this user can currently reach (subscription OR saved) sharing one of `canonicalUrls`. */
async function accessibleIdsByCanonical(tx: Tx, userId: string, canonicalUrls: string[]): Promise<string[]> {
  const rows = await tx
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
        inArray(items.canonicalUrl, canonicalUrls),
        sql`(${subscriptions.sourceId} is not null or ${userItemStates.savedAt} is not null)`,
      ),
    );
  return rows.map((row) => row.id);
}

/** Sets readAt across `itemIds`, preserving the earliest non-null timestamp when marking read. */
async function setReadAt(tx: Tx, userId: string, itemIds: string[], read: boolean, now: Date): Promise<void> {
  if (itemIds.length === 0) return;
  await tx
    .insert(userItemStates)
    .values(itemIds.map((id) => ({ userId, itemId: id, readAt: read ? now : null })))
    .onConflictDoUpdate({
      target: [userItemStates.userId, userItemStates.itemId],
      set: { readAt: read ? sql`coalesce(${userItemStates.readAt}, excluded.read_at)` : null },
    });
}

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
      .select({ canonicalUrl: items.canonicalUrl, savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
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

    // `saved` stays physical-item-specific: only the target row is touched.
    if (patch.saved !== undefined) {
      const savedAt = patch.saved
        ? sql`coalesce(${userItemStates.savedAt}, excluded.saved_at)`
        : null;
      await tx
        .insert(userItemStates)
        .values({ userId, itemId, savedAt: patch.saved ? now : null })
        .onConflictDoUpdate({
          target: [userItemStates.userId, userItemStates.itemId],
          set: { savedAt: savedAt as SQL | null },
        });
    }

    // `read` is canonical: every same-canonical item this user can reach flips together.
    let readTargetIds: string[] = [];
    if (patch.read !== undefined) {
      readTargetIds = await accessibleIdsByCanonical(tx, userId, [authorized.canonicalUrl]);
      await setReadAt(tx, userId, readTargetIds, patch.read, now);
    }

    // Remove rows the patch left with both timestamps null. The upserts above already
    // hold each row's lock until commit, so this cannot erase a later waiting write.
    const touchedIds = patch.saved !== undefined ? [itemId, ...readTargetIds] : readTargetIds;
    if (touchedIds.length > 0) {
      await tx
        .delete(userItemStates)
        .where(
          and(
            eq(userItemStates.userId, userId),
            inArray(userItemStates.itemId, Array.from(new Set(touchedIds))),
            isNull(userItemStates.savedAt),
            isNull(userItemStates.readAt),
          ),
        );
    }

    return {
      ok: true,
      saved: patch.saved ?? Boolean(authorized.savedAt),
      read: patch.read ?? Boolean(authorized.readAt),
    };
  });
}

export async function markItemsRead(userId: string, itemIds: string[]): Promise<number> {
  const validIds = Array.from(new Set(itemIds.filter((id) => UUID_RE.test(id)))).slice(0, 200);
  if (validIds.length === 0) return 0;

  const now = new Date();
  return db.transaction(async (tx) => {
    // Resolve the authorized targets among the valid inputs, then expand to their
    // canonical groups so a read marks every same-canonical item this user can reach.
    const targets = await tx
      .select({ canonicalUrl: items.canonicalUrl })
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

    if (targets.length === 0) return 0;

    const canonicalUrls = Array.from(new Set(targets.map((t) => t.canonicalUrl)));
    const groupIds = await accessibleIdsByCanonical(tx, userId, canonicalUrls);
    await setReadAt(tx, userId, groupIds, true, now);
    return groupIds.length;
  });
}
