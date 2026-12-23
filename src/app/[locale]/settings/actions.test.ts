import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { apiTokens, feedTokens, subscriptions, user } from '@/server/db/schema';
import { sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { savePushSubscription } from '@/server/push/subscriptions';

const requireUser = vi.fn();
const verifyPassword = vi.fn();
const deleteAvatar = vi.fn();
const saveAvatar = vi.fn();
vi.mock('@/server/auth/auth', () => ({ getAuth: () => ({ api: { verifyPassword: (...args: unknown[]) => verifyPassword(...args) } }) }));
vi.mock('@/server/auth/guard', () => ({ requireUser: () => requireUser() }));
vi.mock('@/server/media/avatar', () => ({
  deleteAvatar: (...args: unknown[]) => deleteAvatar(...args),
  saveAvatar: (...args: unknown[]) => saveAvatar(...args),
  MAX_AVATAR_BYTES: 5 * 1024 * 1024,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// Stub DNS validation (which would otherwise hit the network) while keeping the
// real save/remove functions so device-cap and ownership behavior is exercised.
vi.mock('@/server/push/subscriptions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/push/subscriptions')>();
  return {
    ...actual,
    validatePushEndpoint: async (endpoint: string) => {
      const url = new URL(endpoint);
      if (url.protocol !== 'https:') throw new Error('https');
      if (url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname.endsWith('.localhost') || url.hostname.endsWith('.local')) {
        throw new Error('private');
      }
      return url.toString();
    },
  };
});

const { setAppearanceAction, deleteAccountAction, subscribePushAction, unsubscribePushAction, setPushQuietHoursAction, uploadAvatarAction } =
  await import('./actions');

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe('settings actions', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    requireUser.mockReset();
    await db.insert(user).values({ id: 'user-1', name: 'Test', email: 'settings@example.test' });
    requireUser.mockResolvedValue({ id: 'user-1', name: 'Test', role: 'user' });
    verifyPassword.mockReset();
    deleteAvatar.mockReset();
    saveAvatar.mockReset();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('persists a valid appearance choice on the user row', async () => {
    await setAppearanceAction(form({ theme: 'ravn', mode: 'light' }));
    const [row] = await db.select().from(user).where(eq(user.id, 'user-1'));
    expect(row!.theme).toBe('ravn');
    expect(row!.themeMode).toBe('light');
  });

  it('rejects invalid theme and mode values', async () => {
    await expect(setAppearanceAction(form({ theme: 'neon', mode: 'dark' }))).rejects.toThrow('invalid_appearance');
    await expect(setAppearanceAction(form({ theme: 'fjord', mode: 'blue' }))).rejects.toThrow('invalid_appearance');
    const [row] = await db.select().from(user).where(eq(user.id, 'user-1'));
    expect(row!.theme).toBe('fjord');
  });

  it('deletes the account and its data only with the right password and confirmation', async () => {
    const [src] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();
    await db.insert(subscriptions).values({ userId: 'user-1', sourceId: src!.id });
    await db.insert(apiTokens).values({ userId: 'user-1', name: 'T', tokenHash: 'h', prefix: 'p', scopes: ['read:me'] });
    await db.insert(feedTokens).values({ userId: 'user-1', version: 0 });

    verifyPassword.mockRejectedValueOnce(new Error('bad password'));
    expect(await deleteAccountAction(form({ password: 'wrong', confirm: 'DELETE' }))).toEqual({ error: 'invalid_password' });
    expect(await deleteAccountAction(form({ password: 'right', confirm: 'nope' }))).toEqual({ error: 'confirm_mismatch' });
    expect(await db.select().from(user).where(eq(user.id, 'user-1'))).toHaveLength(1);

    verifyPassword.mockResolvedValueOnce({ status: true });
    expect(await deleteAccountAction(form({ password: 'right', confirm: 'DELETE' }))).toEqual({ ok: true });
    expect(await db.select().from(user).where(eq(user.id, 'user-1'))).toHaveLength(0);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    expect(await db.select().from(apiTokens)).toHaveLength(0);
    expect(await db.select().from(feedTokens)).toHaveLength(0);
    expect(deleteAvatar).toHaveBeenCalledWith('user-1');
  });

  it('surfaces last_admin and leaves the sole admin intact', async () => {
    await db.update(user).set({ role: 'admin' }).where(eq(user.id, 'user-1'));
    verifyPassword.mockResolvedValueOnce({ status: true });
    expect(await deleteAccountAction(form({ password: 'right', confirm: 'DELETE' }))).toEqual({ error: 'last_admin' });
    expect(await db.select().from(user).where(eq(user.id, 'user-1'))).toHaveLength(1);
    expect(deleteAvatar).not.toHaveBeenCalled();
  });

  it('saves and removes push subscriptions and rejects malformed ones', async () => {
    expect(await subscribePushAction(form({ subscription: 'not json' }))).toEqual({ error: 'invalid_subscription' });
    expect(await subscribePushAction(form({ subscription: JSON.stringify({ endpoint: 'ftp://x' }) }))).toEqual({
      error: 'invalid_subscription',
    });
    expect(
      await subscribePushAction(
        form({ subscription: JSON.stringify({ endpoint: 'https://127.0.0.1/sub', keys: { p256dh: 'p', auth: 'a' } }) }),
      ),
    ).toEqual({ error: 'invalid_subscription' });
    const subscription = JSON.stringify({ endpoint: 'https://example.com/sub', keys: { p256dh: 'p', auth: 'a' } });
    expect(await subscribePushAction(form({ subscription, userAgent: 'test' }))).toEqual({ ok: true });
    expect(await unsubscribePushAction(form({ endpoint: 'https://example.com/sub' }))).toEqual({ ok: true });
    expect(await setPushQuietHoursAction(form({ quietStart: '8', quietEnd: '8' }))).toEqual({
      error: 'invalid_input',
    });
  });

  it('maps the device limit to the existing invalid_subscription error', async () => {
    for (let i = 1; i <= 10; i++) {
      await savePushSubscription('user-1', {
        endpoint: `https://example.com/sub-${i}`,
        keys: { p256dh: 'p', auth: 'a' },
      });
    }
    const result = await subscribePushAction(
      form({
        subscription: JSON.stringify({ endpoint: 'https://example.com/sub-11', keys: { p256dh: 'p', auth: 'a' } }),
        userAgent: 'test',
      }),
    );
    expect(result).toEqual({ error: 'invalid_subscription' });
  });

  it('propagates the guard when there is no session', async () => {
    requireUser.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(setAppearanceAction(form({ theme: 'fjord', mode: 'dark' }))).rejects.toThrow('NEXT_REDIRECT');
  });

  it('rejects an avatar over the 5 MiB cap before saving', async () => {
    const data = new FormData();
    data.set('avatar', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'over.png', { type: 'image/png' }));
    expect(await uploadAvatarAction(data)).toEqual({ error: 'invalid_file' });
    expect(saveAvatar).not.toHaveBeenCalled();
  });
});
