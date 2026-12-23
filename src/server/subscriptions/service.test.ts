import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { sources, subscriptions, user } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import {
  getSubscribedSourceIds,
  getSubscription,
  listSubscriptions,
  removeSubscription,
  subscribeUserBySourceKey,
  summarizeSubscriptionHealth,
  setSubscriptionDisplayMode,
  unsubscribeUserBySourceKey,
  upsertSubscription,
  upsertSubscriptions,
} from './service';

describe('subscriptions service', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
    await db.insert(user).values({ id: 'user-1', name: 'U', email: 'u@example.test', emailVerified: true });
  });
  afterAll(async () => {
    await closeDb();
  });

  async function makeSource(key: string, name: string) {
    const [row] = await db
      .insert(sources)
      .values({ key, name, url: `https://${key}.example` })
      .returning();
    return row;
  }

  it('subscribes with headline + teaser as the default display mode', async () => {
    const dr = await makeSource('dr', 'DR');
    await upsertSubscription('user-1', dr.id);
    expect(await getSubscription('user-1', dr.id)).toEqual({ displayMode: 'teaser', tags: [] });
    const list = await listSubscriptions('user-1');
    expect(list).toEqual([
      expect.objectContaining({ sourceId: dr.id, sourceKey: 'dr', sourceName: 'DR', displayMode: 'teaser' }),
    ]);
    expect(list[0]!.createdAt).toBeInstanceOf(Date);
  });

  it('keeps the existing mode when upserting without a mode', async () => {
    const dr = await makeSource('dr', 'DR');
    await upsertSubscription('user-1', dr.id, 'teaser');
    await upsertSubscription('user-1', dr.id);
    expect(await getSubscription('user-1', dr.id)).toEqual({ displayMode: 'teaser', tags: [] });
    await upsertSubscription('user-1', dr.id, 'headline');
    expect(await getSubscription('user-1', dr.id)).toEqual({ displayMode: 'headline', tags: [] });
  });

  it('changes display mode only for existing subscriptions', async () => {
    const dr = await makeSource('dr', 'DR');
    expect(await setSubscriptionDisplayMode('user-1', dr.id, 'teaser')).toBe(false);
    await upsertSubscription('user-1', dr.id);
    expect(await setSubscriptionDisplayMode('user-1', dr.id, 'teaser')).toBe(true);
    expect(await getSubscription('user-1', dr.id)).toEqual({ displayMode: 'teaser', tags: [] });
  });

  it('ignores unknown sources instead of failing on the foreign key', async () => {
    await upsertSubscription('user-1', '00000000-0000-0000-0000-000000000000');
    expect(await getSubscribedSourceIds('user-1')).toEqual([]);
  });

  it('batch upserts: dedupes by source, last tags win, preserves mode/push when tags omitted', async () => {
    const a = await makeSource('a', 'A');
    const b = await makeSource('b', 'B');
    const c = await makeSource('c', 'C');
    await upsertSubscription('user-1', a.id, 'headline', ['keep']);
    await db
      .update(subscriptions)
      .set({ pushEnabled: false })
      .where(and(eq(subscriptions.userId, 'user-1'), eq(subscriptions.sourceId, a.id)));

    await upsertSubscriptions('user-1', [
      { sourceId: a.id }, // existing, no tags -> preserve mode/push/tags
      { sourceId: b.id, tags: ['first'] }, // new with tags
      { sourceId: b.id, tags: ['second'] }, // duplicate -> last tags win
      { sourceId: c.id }, // new without tags -> empty tags
    ]);

    const rows = await db
      .select({
        sourceId: subscriptions.sourceId,
        displayMode: subscriptions.displayMode,
        tags: subscriptions.tags,
        pushEnabled: subscriptions.pushEnabled,
      })
      .from(subscriptions)
      .where(eq(subscriptions.userId, 'user-1'))
      .orderBy(asc(subscriptions.sourceId));

    const bySource = new Map(rows.map((r) => [r.sourceId, r]));
    expect(bySource.get(a.id)).toEqual({
      sourceId: a.id,
      displayMode: 'headline',
      tags: ['keep'],
      pushEnabled: false,
    });
    expect(bySource.get(b.id)).toEqual({
      sourceId: b.id,
      displayMode: 'teaser',
      tags: ['second'],
      pushEnabled: true,
    });
    expect(bySource.get(c.id)).toEqual({
      sourceId: c.id,
      displayMode: 'teaser',
      tags: [],
      pushEnabled: true,
    });
  });

  it('removes subscriptions and lists subscribed source ids', async () => {
    const dr = await makeSource('dr', 'DR');
    const tv2 = await makeSource('tv2', 'TV2');
    await upsertSubscription('user-1', dr.id);
    await upsertSubscription('user-1', tv2.id);
    expect((await getSubscribedSourceIds('user-1')).sort()).toEqual([dr.id, tv2.id].sort());
    expect(await removeSubscription('user-1', dr.id)).toBe(true);
    expect(await removeSubscription('user-1', dr.id)).toBe(false);
    expect(await getSubscribedSourceIds('user-1')).toEqual([tv2.id]);
    expect(await getSubscription('user-1', dr.id)).toBeNull();
  });

  it('summarizes stale and failing subscribed sources', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    const base = { sourceEnabled: true, sourceCreatedAt: new Date(now.getTime() - 86_400_000) };
    const summary = summarizeSubscriptionHealth(
      [
        { ...base, sourceId: 'id-ok', sourceKey: 'ok', sourceName: 'OK', lastOkAt: new Date(now.getTime() - 60_000), consecutiveFailures: 0 },
        { ...base, sourceId: 'id-stale', sourceKey: 'stale', sourceName: 'Stale', lastOkAt: new Date(now.getTime() - 60 * 60_000), consecutiveFailures: 0 },
        { ...base, sourceId: 'id-fail', sourceKey: 'fail', sourceName: 'Fail', lastOkAt: now, consecutiveFailures: 2 },
        { ...base, sourceId: 'id-off', sourceKey: 'off', sourceName: 'Off', sourceEnabled: false, lastOkAt: null, consecutiveFailures: 3 },
      ],
      10,
      now,
    );
    expect(summary.stale.map((s) => s.sourceKey)).toEqual(['stale']);
    expect(summary.failing.map((s) => s.sourceKey)).toEqual(['fail']);
  });

  it('subscribes and unsubscribes by sourceKey, rejecting disabled or unknown sources on subscribe while allowing unsubscribe on disabled sources', async () => {
    const active = await makeSource('dr', 'DR');
    const [disabled] = await db
      .insert(sources)
      .values({ key: 'off', name: 'Off', url: 'https://off.dk', enabled: false })
      .returning();
    expect(disabled).toBeDefined();

    expect(await subscribeUserBySourceKey('user-1', 'nope')).toEqual({ error: 'not_found' });
    expect(await subscribeUserBySourceKey('user-1', 'off')).toEqual({ error: 'source_disabled' });

    const ok = await subscribeUserBySourceKey('user-1', 'dr', 'teaser', ['News', 'DK']);
    expect(ok).toEqual({
      ok: true,
      sourceKey: 'dr',
      displayMode: 'teaser',
      tags: ['news', 'dk'],
    });

    await db.update(sources).set({ enabled: false }).where(eq(sources.id, active.id));
    expect(await unsubscribeUserBySourceKey('user-1', 'nope')).toEqual({ error: 'not_found' });
    expect(await unsubscribeUserBySourceKey('user-1', 'dr')).toEqual({ ok: true, removed: true });
    expect(await getSubscribedSourceIds('user-1')).toEqual([]);
  });
});
