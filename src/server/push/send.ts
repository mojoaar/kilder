import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db';
import { user } from '../db/auth-schema';
import { pushSubscriptions } from '../db/schema';
import { activeUserWhere, isUserBanned } from '../auth/ban';
import { getEnv } from '../env';
import { logger } from '../logger';
import { deletePushSubscriptionById, listPushSubscriptions } from './subscriptions';
import { deliverPush, PUSH_CONCURRENCY } from './delivery';

export type PushPayload = { title: string; body: string; url: string; tag?: string };

export function pushConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

function hourInTimeZone(date: Date, timeZone: string): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone,
    }).format(date);
    const parsed = Number(formatted);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 23) return parsed;
  } catch {
    // Fall back to UTC if an invalid timezone string was supplied.
  }
  return date.getUTCHours();
}

export function isWithinQuietHours(
  start: number | null | undefined,
  end: number | null | undefined,
  now: Date = new Date(),
  timeZone: string = process.env.TZ || 'UTC',
): boolean {
  if (start == null || end == null) return false;
  if (start < 0 || start > 23 || end < 0 || end > 23 || start === end) return false;
  const hour = hourInTimeZone(now, timeZone);
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

function vapidDetails() {
  const env = getEnv();
  const subject = env.VAPID_SUBJECT || env.APP_URL;
  return { subject, publicKey: env.VAPID_PUBLIC_KEY!, privateKey: env.VAPID_PRIVATE_KEY! };
}

/** Sends one payload to all of a user's devices; removes gone endpoints, counts other failures. */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
  options?: { now?: Date; timeZone?: string; bypassQuietHours?: boolean },
): Promise<{ sent: number; removed: number; failed: number }> {
  if (!pushConfigured()) return { sent: 0, removed: 0, failed: 0 };
  const [owner] = await db
    .select({
      banned: user.banned,
      banExpires: user.banExpires,
      pushQuietStart: user.pushQuietStart,
      pushQuietEnd: user.pushQuietEnd,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!owner || isUserBanned(owner)) return { sent: 0, removed: 0, failed: 0 };
  if (
    !options?.bypassQuietHours &&
    isWithinQuietHours(owner.pushQuietStart, owner.pushQuietEnd, options?.now, options?.timeZone)
  ) {
    return { sent: 0, removed: 0, failed: 0 };
  }
  const subs = await listPushSubscriptions(userId);
  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (const sub of subs) {
    try {
      await deliverPush(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { vapidDetails: vapidDetails(), ttl: 3_600 },
      );
      sent++;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await deletePushSubscriptionById(sub.id);
        removed++;
      } else {
        failed++;
        // Atomic increment so concurrent sends never lose a failure count.
        await db
          .update(pushSubscriptions)
          .set({
            failureCount: sql`${pushSubscriptions.failureCount} + 1`,
            lastFailureAt: new Date(),
          })
          .where(eq(pushSubscriptions.id, sub.id));
        // Log only safe fields: never the endpoint, keys, or response body.
        logger.error({ subscriptionId: sub.id, statusCode: status }, 'push send failed');
      }
    }
  }
  return { sent, removed, failed };
}

/** Runs `worker` over `items` with at most `limit` tasks in flight, preserving item order per slot. */
async function forEachWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      await worker(items[index]!);
    }
  });
  await Promise.all(runners);
}

/** Sends the payload to every user in the list that has at least one push subscription. */
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
  options?: { now?: Date; timeZone?: string },
): Promise<number> {
  if (!pushConfigured() || userIds.length === 0) return 0;
  const rows = await db
    .selectDistinct({ userId: pushSubscriptions.userId })
    .from(pushSubscriptions)
    .innerJoin(user, eq(user.id, pushSubscriptions.userId))
    .where(and(inArray(pushSubscriptions.userId, userIds), activeUserWhere()));
  let sent = 0;
  // Bounded concurrency across users; each user's own devices stay in order.
  await forEachWithConcurrency(rows, PUSH_CONCURRENCY, async (row) => {
    const result = await sendPushToUser(row.userId, payload, {
      now: options?.now,
      timeZone: options?.timeZone,
    });
    sent += result.sent;
  });
  return sent;
}
