import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { sources, subscriptions } from '@/server/db/schema';
import { runMigrations } from '@/server/db/migrate';
import { resetDb } from '@/test/db';

const sendNotification = vi.fn();
vi.mock('web-push', () => ({ sendNotification: (...args: unknown[]) => sendNotification(...args) }));

import {
  listPushSubscriptions,
  savePushSubscription,
  validatePushEndpoint,
} from './subscriptions';
import { isWithinQuietHours, sendPushToUser, sendPushToUsers } from './send';
import { runSource } from '@/server/sources/scrape';

const publicLookup = async () => [{ address: '142.250.74.106' }];

describe('push endpoint validation & ownership', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await db.insert(user).values([
      { id: 'user-a', name: 'A', email: 'a@example.test', emailVerified: true },
      { id: 'user-b', name: 'B', email: 'b@example.test', emailVerified: true },
    ]);
  });
  afterAll(async () => {
    await closeDb();
  });

  it('rejects non-https push endpoints', async () => {
    await expect(
      validatePushEndpoint('http://fcm.googleapis.com/fcm/send/abc', publicLookup),
    ).rejects.toThrow(/https/i);
  });

  it('rejects loopback, localhost, and private-resolving push endpoints', async () => {
    await expect(validatePushEndpoint('https://127.0.0.1/push', publicLookup)).rejects.toThrow();
    await expect(validatePushEndpoint('https://localhost/push', publicLookup)).rejects.toThrow();
    await expect(
      validatePushEndpoint('https://internal.example/push', async () => [{ address: '10.0.0.5' }]),
    ).rejects.toThrow();
    await expect(
      validatePushEndpoint('https://fcm.googleapis.com/fcm/send/abc', publicLookup),
    ).resolves.toBe('https://fcm.googleapis.com/fcm/send/abc');
  });

  it('blocks cross-user subscription hijack while allowing same-user key updates', async () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/device-1';
    const first = await savePushSubscription('user-a', {
      endpoint,
      keys: { p256dh: 'p1', auth: 'a1' },
    });
    expect(first).toEqual({ ok: true });

    const hijack = await savePushSubscription('user-b', {
      endpoint,
      keys: { p256dh: 'p-evil', auth: 'a-evil' },
    });
    expect(hijack).toEqual({ error: 'conflict' });

    const rowsA = await listPushSubscriptions('user-a');
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]!.p256dh).toBe('p1');
    expect(await listPushSubscriptions('user-b')).toHaveLength(0);

    const update = await savePushSubscription('user-a', {
      endpoint,
      keys: { p256dh: 'p2', auth: 'a2' },
    });
    expect(update).toEqual({ ok: true });
    const updatedA = await listPushSubscriptions('user-a');
    expect(updatedA[0]!.p256dh).toBe('p2');
  });

  it('evaluates overnight and daytime quiet hours accurately', () => {
    expect(isWithinQuietHours(22, 7, new Date('2026-12-22T23:30:00Z'), 'UTC')).toBe(true);
    expect(isWithinQuietHours(22, 7, new Date('2026-12-22T05:30:00Z'), 'UTC')).toBe(true);
    expect(isWithinQuietHours(22, 7, new Date('2026-12-22T12:00:00Z'), 'UTC')).toBe(false);
    expect(isWithinQuietHours(9, 17, new Date('2026-12-22T12:00:00Z'), 'UTC')).toBe(true);
    expect(isWithinQuietHours(null, null, new Date('2026-12-22T23:30:00Z'), 'UTC')).toBe(false);
  });

  it('skips subscribers with pushEnabled=false during source scrapes', async () => {
    sendNotification.mockReset();
    sendNotification.mockResolvedValue({});
    const [src] = await db
      .insert(sources)
      .values({
        key: 'custom-rss-test',
        kind: 'rss',
        name: 'Custom RSS',
        url: 'https://news.example/rss.xml',
        homeUrl: 'https://news.example',
      })
      .returning();
    await db.insert(subscriptions).values([
      { userId: 'user-a', sourceId: src!.id, pushEnabled: true },
      { userId: 'user-b', sourceId: src!.id, pushEnabled: false },
    ]);
    await savePushSubscription('user-a', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/a',
      keys: { p256dh: 'pa', auth: 'aa' },
    });
    await savePushSubscription('user-b', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/b',
      keys: { p256dh: 'pb', auth: 'ab' },
    });

    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Breaking</title><link>https://news.example/1</link></item></channel></rss>`;
    await runSource(src!.id, {
      fetcher: async (url) => ({ text: rss, finalUrl: url }),
      enrichPending: async () => {},
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification.mock.calls[0]![0]).toMatchObject({
      endpoint: 'https://fcm.googleapis.com/fcm/send/a',
    });
  });

  it('suppresses pushes during user quiet hours unless bypassQuietHours is set', async () => {
    sendNotification.mockReset();
    sendNotification.mockResolvedValue({});
    await db
      .insert(user)
      .values({
        id: 'user-quiet',
        name: 'Quiet',
        email: 'quiet@example.test',
        emailVerified: true,
        pushQuietStart: 22,
        pushQuietEnd: 7,
      });
    await savePushSubscription('user-a', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/awake',
      keys: { p256dh: 'pa', auth: 'aa' },
    });
    await savePushSubscription('user-quiet', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/quiet',
      keys: { p256dh: 'pq', auth: 'aq' },
    });

    const sent = await sendPushToUsers(
      ['user-a', 'user-quiet'],
      { title: 'Night', body: 'Item', url: '/' },
      { now: new Date('2026-12-22T23:30:00Z'), timeZone: 'UTC' },
    );
    expect(sent).toBe(1);
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification.mock.calls[0]![0]).toMatchObject({
      endpoint: 'https://fcm.googleapis.com/fcm/send/awake',
    });

    const bypassed = await sendPushToUser(
      'user-quiet',
      { title: 'Test', body: 'Test push', url: '/' },
      { bypassQuietHours: true, now: new Date('2026-12-22T23:30:00Z'), timeZone: 'UTC' },
    );
    expect(bypassed.sent).toBe(1);
  });
});
