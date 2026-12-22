import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { pushSubscriptions } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { savePushSubscription, listPushSubscriptions, removePushSubscription } from './subscriptions';

const sendNotification = vi.fn();
vi.mock('web-push', () => ({ sendNotification: (...args: unknown[]) => sendNotification(...args) }));

const { sendPushToUser, sendPushToUsers, pushConfigured } = await import('./send');

describe('push notifications', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    sendNotification.mockReset();
  });
  afterAll(async () => {
    await closeDb();
  });

  async function subscribe(userId: string, endpoint: string) {
    await savePushSubscription(userId, { endpoint, keys: { p256dh: 'p', auth: 'a' } });
  }

  it('saves, dedupes by endpoint and removes subscriptions', async () => {
    await subscribe('user-1', 'https://push.example/a');
    await subscribe('user-1', 'https://push.example/a');
    expect(await listPushSubscriptions('user-1')).toHaveLength(1);
    expect(await removePushSubscription('user-1', 'https://push.example/a')).toBe(true);
    expect(await listPushSubscriptions('user-1')).toHaveLength(0);
  });

  it('sends to every device and removes gone endpoints', async () => {
    await subscribe('user-1', 'https://push.example/ok');
    await subscribe('user-1', 'https://push.example/gone');
    sendNotification
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }));
    const result = await sendPushToUser('user-1', { title: 'Hi', body: 'Body', url: '/' });
    expect(result).toEqual({ sent: 1, removed: 1, failed: 0 });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const left = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, 'user-1'));
    expect(left).toHaveLength(1);
    expect(left[0]!.endpoint).toBe('https://push.example/ok');
  });

  it('counts other failures without throwing and only pushes users with subscriptions', async () => {
    await subscribe('user-1', 'https://push.example/a');
    sendNotification.mockRejectedValueOnce(Object.assign(new Error('boom'), { statusCode: 500 }));
    expect(await sendPushToUser('user-1', { title: 'Hi', body: 'B', url: '/' })).toEqual({ sent: 0, removed: 0, failed: 1 });
    const [row] = await db.select().from(pushSubscriptions);
    expect(row!.failureCount).toBe(1);

    sendNotification.mockResolvedValue({});
    expect(await sendPushToUsers(['user-1', 'user-without-subs'], { title: 'New', body: 'B', url: '/' })).toBe(1);
    expect(pushConfigured()).toBe(true);
  });
});
