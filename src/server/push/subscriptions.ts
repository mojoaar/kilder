import { and, eq } from 'drizzle-orm';
import { db } from '../db';
import { pushSubscriptions } from '../db/schema';
import { resolveFetchableUrl, ScrapeError, type Lookup } from '../sources/fetch';

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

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
): Promise<{ ok: true } | { error: 'invalid_endpoint' | 'conflict' }> {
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
  const updated = await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: values,
      setWhere: eq(pushSubscriptions.userId, userId),
    })
    .returning({ id: pushSubscriptions.id });
  if (updated.length === 0) return { error: 'conflict' };
  return { ok: true };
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
