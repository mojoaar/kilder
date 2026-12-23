import { and, asc, eq, sql } from 'drizzle-orm';
import { parseTags } from '@/lib/tags';
import { db } from '../db';
import { sources, subscriptions, type DisplayMode } from '../db/schema';
import { isSourceStale } from '../sources/health';

export type SubscriptionView = {
  sourceId: string;
  sourceKey: string;
  sourceName: string;
  displayMode: DisplayMode;
  tags: string[];
  pushEnabled: boolean;
  createdAt: Date;
  sourceEnabled: boolean;
  lastOkAt: Date | null;
  sourceCreatedAt: Date;
  consecutiveFailures: number;
};

export async function listSubscriptions(userId: string): Promise<SubscriptionView[]> {
  return db
    .select({
      sourceId: subscriptions.sourceId,
      sourceKey: sources.key,
      sourceName: sources.name,
      displayMode: subscriptions.displayMode,
      tags: subscriptions.tags,
      pushEnabled: subscriptions.pushEnabled,
      createdAt: subscriptions.createdAt,
      sourceEnabled: sources.enabled,
      lastOkAt: sources.lastOkAt,
      sourceCreatedAt: sources.createdAt,
      consecutiveFailures: sources.consecutiveFailures,
    })
    .from(subscriptions)
    .innerJoin(sources, eq(sources.id, subscriptions.sourceId))
    .where(eq(subscriptions.userId, userId))
    .orderBy(asc(sources.name));
}

export async function getSubscription(
  userId: string,
  sourceId: string,
): Promise<{ displayMode: DisplayMode; tags: string[] } | null> {
  const [row] = await db
    .select({ displayMode: subscriptions.displayMode, tags: subscriptions.tags })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.sourceId, sourceId)));
  return row ?? null;
}

/** Subscribes the user, defaulting to teaser and keeping an existing mode when omitted. */
export async function upsertSubscription(
  userId: string,
  sourceId: string,
  displayMode?: DisplayMode,
  tags?: string[],
): Promise<void> {
  const [source] = await db
    .select({ id: sources.id, enabled: sources.enabled })
    .from(sources)
    .where(eq(sources.id, sourceId));
  if (!source || !source.enabled) return;
  const existing = await getSubscription(userId, sourceId);
  if (existing) {
    if (displayMode) await setSubscriptionDisplayMode(userId, sourceId, displayMode);
    if (tags) await setSubscriptionTags(userId, sourceId, tags);
    return;
  }
  await db
    .insert(subscriptions)
    .values({ userId, sourceId, displayMode: displayMode ?? 'teaser', tags: tags ?? [] })
    .onConflictDoNothing();
}

export type SubscriptionUpsertEntry = {
  sourceId: string;
  tags?: string[];
};

/**
 * Batch-inserts or updates a user's subscriptions in a constant number of SQL
 * statements. Each entry may supply tags; omitting them preserves any existing
 * subscription (mode/push/tags) or defaults a new one to empty tags. Duplicate
 * source IDs keep the last supplied tags. Only ever touches the tags column of
 * existing rows, so display mode and push are never reset on conflict.
 */
export async function upsertSubscriptions(
  userId: string,
  entries: SubscriptionUpsertEntry[],
): Promise<void> {
  const matchedIds = new Set<string>();
  const explicitTags = new Map<string, string[]>();
  for (const entry of entries) {
    matchedIds.add(entry.sourceId);
    if (entry.tags !== undefined) explicitTags.set(entry.sourceId, entry.tags);
  }
  if (matchedIds.size === 0) return;

  await db.transaction(async (tx) => {
    if (explicitTags.size > 0) {
      const taggedRows: (typeof subscriptions.$inferInsert)[] = [...explicitTags].map(
        ([sourceId, tags]) => ({ userId, sourceId, displayMode: 'teaser', tags }),
      );
      await tx
        .insert(subscriptions)
        .values(taggedRows)
        .onConflictDoUpdate({
          target: [subscriptions.userId, subscriptions.sourceId],
          set: { tags: sql`excluded.tags` },
        });
    }
    const untaggedNew = [...matchedIds].filter((id) => !explicitTags.has(id));
    if (untaggedNew.length > 0) {
      const untaggedRows: (typeof subscriptions.$inferInsert)[] = untaggedNew.map((sourceId) => ({
        userId,
        sourceId,
        displayMode: 'teaser',
        tags: [],
      }));
      await tx.insert(subscriptions).values(untaggedRows).onConflictDoNothing();
    }
  });
}

export async function setSubscriptionDisplayMode(
  userId: string,
  sourceId: string,
  displayMode: DisplayMode,
): Promise<boolean> {
  const updated = await db
    .update(subscriptions)
    .set({ displayMode })
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.sourceId, sourceId)))
    .returning({ sourceId: subscriptions.sourceId });
  return updated.length > 0;
}

export async function setSubscriptionTags(
  userId: string,
  sourceId: string,
  tags: string[],
): Promise<boolean> {
  const updated = await db
    .update(subscriptions)
    .set({ tags })
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.sourceId, sourceId)))
    .returning({ sourceId: subscriptions.sourceId });
  return updated.length > 0;
}

export async function removeSubscription(userId: string, sourceId: string): Promise<boolean> {
  const deleted = await db
    .delete(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.sourceId, sourceId)))
    .returning({ sourceId: subscriptions.sourceId });
  return deleted.length > 0;
}

export async function setSubscriptionPushEnabled(
  userId: string,
  sourceId: string,
  pushEnabled: boolean,
): Promise<boolean> {
  const updated = await db
    .update(subscriptions)
    .set({ pushEnabled })
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.sourceId, sourceId)))
    .returning({ sourceId: subscriptions.sourceId });
  return updated.length > 0;
}

export async function subscribeUserBySourceKey(
  userId: string,
  sourceKey: string,
  displayMode?: DisplayMode,
  tags?: string[],
): Promise<
  | { ok: true; sourceKey: string; displayMode: DisplayMode; tags: string[] }
  | { error: 'not_found' | 'source_disabled' }
> {
  const [source] = await db
    .select({ id: sources.id, key: sources.key, enabled: sources.enabled })
    .from(sources)
    .where(eq(sources.key, sourceKey))
    .limit(1);
  if (!source) return { error: 'not_found' };
  if (!source.enabled) return { error: 'source_disabled' };

  const normalized = tags !== undefined ? parseTags(tags.join(',')) : undefined;
  await upsertSubscription(userId, source.id, displayMode, normalized);
  const updated = await getSubscription(userId, source.id);
  return {
    ok: true,
    sourceKey: source.key,
    displayMode: updated?.displayMode ?? displayMode ?? 'teaser',
    tags: updated?.tags ?? normalized ?? [],
  };
}

export async function unsubscribeUserBySourceKey(
  userId: string,
  sourceKey: string,
): Promise<{ ok: true; removed: boolean } | { error: 'not_found' }> {
  const [source] = await db
    .select({ id: sources.id })
    .from(sources)
    .where(eq(sources.key, sourceKey))
    .limit(1);
  if (!source) return { error: 'not_found' };
  const removed = await removeSubscription(userId, source.id);
  return { ok: true, removed };
}

export async function getSubscribedSourceIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ sourceId: subscriptions.sourceId })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId));
  return rows.map((row) => row.sourceId);
}

export type SubscriptionHealth = {
  stale: { sourceId: string; sourceKey: string; sourceName: string }[];
  failing: { sourceId: string; sourceKey: string; sourceName: string }[];
};

/** Summarizes subscribed sources that are stale or failing, for the overview banner and chips. */
export function summarizeSubscriptionHealth(
  subs: Pick<
    SubscriptionView,
    'sourceId' | 'sourceKey' | 'sourceName' | 'sourceEnabled' | 'lastOkAt' | 'sourceCreatedAt' | 'consecutiveFailures'
  >[],
  intervalMinutes: number,
  now: Date = new Date(),
): SubscriptionHealth {
  const stale: SubscriptionHealth['stale'] = [];
  const failing: SubscriptionHealth['failing'] = [];
  for (const sub of subs) {
    if (!sub.sourceEnabled) continue;
    if (sub.consecutiveFailures > 0) failing.push({ sourceId: sub.sourceId, sourceKey: sub.sourceKey, sourceName: sub.sourceName });
    else if (isSourceStale({ lastOkAt: sub.lastOkAt, createdAt: sub.sourceCreatedAt }, intervalMinutes, now)) {
      stale.push({ sourceId: sub.sourceId, sourceKey: sub.sourceKey, sourceName: sub.sourceName });
    }
  }
  return { stale, failing };
}
