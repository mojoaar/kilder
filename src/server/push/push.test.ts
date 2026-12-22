import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { user } from '@/server/db/auth-schema';
import { runMigrations } from '@/server/db/migrate';
import { resetDb } from '@/test/db';
import {
  listPushSubscriptions,
  savePushSubscription,
  validatePushEndpoint,
} from './subscriptions';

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
});
