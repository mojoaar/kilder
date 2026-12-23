import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { pushSubscriptions } from '../db/schema';
import { resolveFetchableUrl, ScrapeError, type Lookup } from '../sources/fetch';
import { MAX_PUSH_SUBSCRIPTIONS_PER_USER } from './delivery';

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/** Stable 32-bit hash of a user id; collisions only over-serialize saves, never under-lock. */
function userIdLockKey(userId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export async function validatePushEndpoint(endpoint: string, lookup?: Lookup): Promise<string> {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new ScrapeError('invalid', 'Invalid push endpoint URL');
  }
  if (url.protocol !== 'https:') {
    throw new ScrapeError('fetch', 'Push endpoint must use https:');
  }
  await resolveFetchableUrl(url, lookup);
  return url.toString();
}

export async function savePushSubscription(
  userId: string,
  subscription: PushSubscriptionInput,
  userAgent?: string | null,
): Promise<{ ok: true } | { error: 'invalid_endpoint' | 'conflict' | 'limit' }> {
  let url: URL;
  try {
    url = new URL(subscription.endpoint);
  } catch {
    return { error: 'invalid_endpoint' };
  }
  if (url.protocol !== 'https:') return { error: 'invalid_endpoint' };
  const values = {
    userId,
    endpoint: url.toString(),
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    userAgent: userAgent ?? null,
    failureCount: 0,
    lastFailureAt: null,
  };
  return db.transaction(async (tx) => {
    // Serialize per-user saves so the device cap cannot be raced.
    await tx.execute(sql.raw(`select pg_advisory_xact_lock(${userIdLockKey(userId)})`));
    const [existing] = await tx
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, url.toString()))
      .limit(1);
    if (existing) {
      if (existing.userId !== userId) return { error: 'conflict' };
      // Same-owner re-save: update keys without counting a new device.
      await tx.update(pushSubscriptions).set(values).where(eq(pushSubscriptions.id, existing.id));
      return { ok: true };
    }
    const [row] = await tx
      .select({ value: count() })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    if (Number(row?.value ?? 0) >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) return { error: 'limit' };
    await tx.insert(pushSubscriptions).values(values);
    return { ok: true };
  });
}

export async function removePushSubscription(userId: string, endpoint: string): Promise<boolean> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
    .returning({ id: pushSubscriptions.id });
  return rows.length > 0;
}

export async function listPushSubscriptions(userId: string) {
  return db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}

export async function deletePushSubscriptionById(id: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
}

export async function countPushSubscriptions(userId: string): Promise<number> {
  const rows = await listPushSubscriptions(userId);
  return rows.length;
}
