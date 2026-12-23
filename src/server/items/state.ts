import { and, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { db } from '../db';
import { items, subscriptions, userItemStates } from '../db/schema';

export type ItemStateResult = { ok: true; saved: boolean; read: boolean } | { error: 'not_found' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StatePatch = { saved?: boolean; read?: boolean };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ItemRow = { id: string; sourceId: string; canonicalUrl: string };

/**
 * Item rows are always locked FOR UPDATE in ascending `items.id` order, one ascending
 * query per transaction. Enrich's redirect merge locks only the duplicate item row (a
 * single row, so it too is in ascending order). Every path therefore shares one global
 * lock order and cannot deadlock. This serializes state writes against a merge so that
 * either (a) the state write commits first and the merge waits, re-reads the committed
 * state row, and merges it onto the survivor, or (b) the merge commits first and the
 * state write re-evaluates against a now-missing item row and reports not_found/0 without
 * inserting a cascade-doomed state row.
 */

/** Locks every item sharing one of `canonicalUrls` in ascending id order. */
function lockCanonicalGroup(tx: Tx, canonicalUrls: string[]): Promise<ItemRow[]> {
  return tx
    .select({ id: items.id, sourceId: items.sourceId, canonicalUrl: items.canonicalUrl })
    .from(items)
    .where(inArray(items.canonicalUrl, canonicalUrls))
    .orderBy(items.id)
    .for('update');
}

/** Locks the given item ids in ascending id order, returning the rows that still exist. */
function lockItemsById(tx: Tx, itemIds: string[]): Promise<ItemRow[]> {
  return tx
    .select({ id: items.id, sourceId: items.sourceId, canonicalUrl: items.canonicalUrl })
    .from(items)
    .where(inArray(items.id, itemIds))
    .orderBy(items.id)
    .for('update');
}

/** Filters rows to those the user can currently reach (subscription OR saved). */
async function reachableRows<T extends { id: string; sourceId: string }>(
  tx: Tx,
  userId: string,
  rows: T[],
): Promise<T[]> {
  if (rows.length === 0) return [];
  const sourceIds = Array.from(new Set(rows.map((r) => r.sourceId)));
  const itemIds = rows.map((r) => r.id);
  const subs = await tx
    .select({ sourceId: subscriptions.sourceId })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), inArray(subscriptions.sourceId, sourceIds)));
  const subscribed = new Set(subs.map((s) => s.sourceId));
  const saved = await tx
    .select({ itemId: userItemStates.itemId })
    .from(userItemStates)
    .where(
      and(
        eq(userItemStates.userId, userId),
        inArray(userItemStates.itemId, itemIds),
        isNotNull(userItemStates.savedAt),
      ),
    );
  const savedIds = new Set(saved.map((s) => s.itemId));
  return rows.filter((r) => subscribed.has(r.sourceId) || savedIds.has(r.id));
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

function stateWhere(userId: string, itemId: string) {
  return and(eq(userItemStates.userId, userId), eq(userItemStates.itemId, itemId));
}

export async function setItemState(
  userId: string,
  itemId: string,
  patch: StatePatch,
): Promise<ItemStateResult> {
  if (!UUID_RE.test(itemId)) return { error: 'not_found' };

  return db.transaction(async (tx) => {
    const readRequested = patch.read !== undefined;

    // Lock the physical target first. A read patch expands across the whole canonical
    // group, so resolve the canonical URL (plain read) and then lock the group (target
    // included) in ascending id order; a saved-only/empty patch locks just the target.
    let target: ItemRow;
    let group: ItemRow[];
    if (readRequested) {
      const [plain] = await tx
        .select({ canonicalUrl: items.canonicalUrl })
        .from(items)
        .where(eq(items.id, itemId));
      if (!plain) return { error: 'not_found' };
      group = await lockCanonicalGroup(tx, [plain.canonicalUrl]);
      const found = group.find((r) => r.id === itemId);
      if (!found) return { error: 'not_found' };
      target = found;
    } else {
      const [found] = await lockItemsById(tx, [itemId]);
      if (!found) return { error: 'not_found' };
      target = found;
      group = [found];
    }

    // Authorize against the locked row: reachable via subscription OR an existing saved row.
    const reachable = await reachableRows(tx, userId, [target]);
    if (reachable.length === 0) return { error: 'not_found' };

    const [state] = await tx
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(stateWhere(userId, itemId));

    // An empty patch reports current state without writing anything.
    if (patch.saved === undefined && patch.read === undefined) {
      return { ok: true, saved: Boolean(state?.savedAt), read: Boolean(state?.readAt) };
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
    if (readRequested) {
      readTargetIds = (await reachableRows(tx, userId, group)).map((r) => r.id);
      await setReadAt(tx, userId, readTargetIds, patch.read as boolean, now);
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
      saved: patch.saved ?? Boolean(state?.savedAt),
      read: patch.read ?? Boolean(state?.readAt),
    };
  });
}

export async function markItemsRead(userId: string, itemIds: string[]): Promise<number> {
  const validIds = Array.from(new Set(itemIds.filter((id) => UUID_RE.test(id)))).slice(0, 200);
  if (validIds.length === 0) return 0;

  const now = new Date();
  return db.transaction(async (tx) => {
    // Resolve the input ids to canonical URLs and authorize them (plain reads), so only
    // reachable inputs contribute their canonical group — an unauthorized input must not
    // pull unrelated rows into scope.
    const candidates = await tx
      .select({ id: items.id, sourceId: items.sourceId, canonicalUrl: items.canonicalUrl })
      .from(items)
      .where(inArray(items.id, validIds));
    const authorized = await reachableRows(tx, userId, candidates);
    if (authorized.length === 0) return 0;

    // Lock the expanded canonical groups in one ascending-id query (deadlock-free), then
    // re-filter under the lock so any item a concurrent merge deleted is simply absent.
    const canonicalUrls = Array.from(new Set(authorized.map((t) => t.canonicalUrl)));
    const group = await lockCanonicalGroup(tx, canonicalUrls);
    const groupIds = (await reachableRows(tx, userId, group)).map((r) => r.id);
    if (groupIds.length === 0) return 0;

    await setReadAt(tx, userId, groupIds, true, now);
    return groupIds.length;
  });
}
