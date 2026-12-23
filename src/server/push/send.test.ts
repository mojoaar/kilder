import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { pushSubscriptions } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { logger } from '@/server/logger';
import { savePushSubscription, listPushSubscriptions, removePushSubscription } from './subscriptions';

const deliverPush = vi.fn();
vi.mock('./delivery', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./delivery')>();
  return { ...actual, deliverPush: (...args: unknown[]) => deliverPush(...args) };
});

const { sendPushToUser, sendPushToUsers, pushConfigured } = await import('./send');

describe('push notifications', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    deliverPush.mockReset();
    await db.insert(user).values([
      { id: 'user-1', name: 'U1', email: 'u1@example.test', emailVerified: true },
      { id: 'user-2', name: 'U2', email: 'u2@example.test', emailVerified: true },
      { id: 'banned-1', name: 'Banned', email: 'banned@example.test', emailVerified: true, banned: true },
    ]);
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
    deliverPush
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }));
    const result = await sendPushToUser('user-1', { title: 'Hi', body: 'Body', url: '/' });
    expect(result).toEqual({ sent: 1, removed: 1, failed: 0 });
    expect(deliverPush).toHaveBeenCalledTimes(2);
    const left = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, 'user-1'));
    expect(left).toHaveLength(1);
    expect(left[0]!.endpoint).toBe('https://push.example/ok');
  });

  it('counts other failures without throwing and only pushes users with subscriptions', async () => {
    await subscribe('user-1', 'https://push.example/a');
    deliverPush.mockRejectedValueOnce(Object.assign(new Error('boom'), { statusCode: 500 }));
    expect(await sendPushToUser('user-1', { title: 'Hi', body: 'B', url: '/' })).toEqual({ sent: 0, removed: 0, failed: 1 });
    const [row] = await db.select().from(pushSubscriptions);
    expect(row!.failureCount).toBe(1);

    deliverPush.mockResolvedValue({});
    expect(await sendPushToUsers(['user-1', 'user-without-subs'], { title: 'New', body: 'B', url: '/' })).toBe(1);
    expect(pushConfigured()).toBe(true);
  });

  it('never delivers pushes to banned users', async () => {
    await subscribe('user-1', 'https://push.example/active');
    await subscribe('banned-1', 'https://push.example/banned');
    deliverPush.mockResolvedValue({});

    expect(await sendPushToUser('banned-1', { title: 'Test', body: 'Blocked', url: '/' })).toEqual({
      sent: 0,
      removed: 0,
      failed: 0,
    });
    expect(await sendPushToUsers(['user-1', 'banned-1'], { title: 'New', body: 'Headline', url: '/' })).toBe(1);
    expect(deliverPush).toHaveBeenCalledTimes(1);
    expect(deliverPush.mock.calls[0]![0]).toMatchObject({ endpoint: 'https://push.example/active' });
  });

  it('caps simultaneous deliveries at two while preserving per-user order', async () => {
    for (let i = 1; i <= 3; i++) await subscribe('user-1', `https://push.example/a${i}`);
    for (let i = 1; i <= 2; i++) await subscribe('user-2', `https://push.example/b${i}`);
    let active = 0;
    let max = 0;
    const order: string[] = [];
    deliverPush.mockImplementation(async (sub: { endpoint: string }) => {
      active++;
      max = Math.max(max, active);
      order.push(sub.endpoint);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active--;
      return {};
    });

    expect(await sendPushToUsers(['user-1', 'user-2'], { title: 'T', body: 'B', url: '/' })).toBe(5);
    expect(max).toBeLessThanOrEqual(2);
    expect(max).toBe(2);
    const a = order.filter((e) => e.includes('/a')).map((e) => Number(e.slice(-1)));
    const b = order.filter((e) => e.includes('/b')).map((e) => Number(e.slice(-1)));
    expect(a).toEqual([1, 2, 3]);
    expect(b).toEqual([1, 2]);
  });

  it('does not log subscription endpoints or response contents on failure', async () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined as never);
    await subscribe('user-1', 'https://push.example/secret-endpoint');
    deliverPush.mockRejectedValueOnce(
      Object.assign(new Error('Received unexpected response code'), {
        statusCode: 500,
        endpoint: 'https://push.example/secret-endpoint',
        body: 'secret-response-body',
        headers: { authorization: 'vapid-secret' },
      }),
    );
    await sendPushToUser('user-1', { title: 'Hi', body: 'B', url: '/' });
    const logged = JSON.stringify(errorSpy.mock.calls[0]![0]);
    expect(logged).not.toContain('secret-endpoint');
    expect(logged).not.toContain('secret-response-body');
    expect(logged).not.toContain('vapid-secret');
    errorSpy.mockRestore();
  });
});
