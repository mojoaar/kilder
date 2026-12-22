import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '@/test/db';
import { closeDb, db } from '../db';
import { runMigrations } from '../db/migrate';
import { user } from '../db/auth-schema';
import { items, sources, subscriptions } from '../db/schema';
import { pruneSource } from '../sources/retention';
import { getItem, listItems } from './service';
import { markItemsRead, setItemState } from './state';

describe('item saved and read state', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('tracks per-user saved and read state, filters savedOnly/unreadOnly, and deletes clean rows', async () => {
    await db.insert(user).values([
      { id: 'u1', name: 'One', email: 'u1@example.com', emailVerified: true },
      { id: 'u2', name: 'Two', email: 'u2@example.com', emailVerified: true },
    ]);
    const [src] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk/rss' })
      .returning();
    await db.insert(subscriptions).values([
      { userId: 'u1', sourceId: src!.id, displayMode: 'teaser' },
      { userId: 'u2', sourceId: src!.id, displayMode: 'teaser' },
    ]);
    const inserted = await db
      .insert(items)
      .values([
        { sourceId: src!.id, title: 'First', url: 'https://dr.dk/1', canonicalUrl: 'https://dr.dk/1' },
        { sourceId: src!.id, title: 'Second', url: 'https://dr.dk/2', canonicalUrl: 'https://dr.dk/2' },
      ])
      .returning();

    const s1 = await setItemState('u1', inserted[0]!.id, { saved: true, read: true });
    expect(s1).toEqual({ ok: true, saved: true, read: true });

    // User 2 is unaffected
    const u2Page = await listItems({ userId: 'u2' });
    expect(u2Page.data.every((i) => !i.saved && !i.read)).toBe(true);

    const savedPage = await listItems({ userId: 'u1', savedOnly: true });
    expect(savedPage.data.map((i) => i.title)).toEqual(['First']);
    expect(savedPage.data[0]!.saved).toBe(true);
    expect(savedPage.data[0]!.read).toBe(true);

    const unreadPage = await listItems({ userId: 'u1', unreadOnly: true });
    expect(unreadPage.data.map((i) => i.title)).toEqual(['Second']);

    // Clearing both flags deletes the state row cleanly
    const cleared = await setItemState('u1', inserted[0]!.id, { saved: false, read: false });
    expect(cleared).toEqual({ ok: true, saved: false, read: false });
    const single = await getItem('u1', inserted[0]!.id);
    expect(single?.saved).toBe(false);
    expect(single?.read).toBe(false);

    // Bulk markItemsRead marks up to 100 items read
    const count = await markItemsRead('u1', inserted.map((i) => i.id));
    expect(count).toBe(2);
    const afterBulk = await listItems({ userId: 'u1', unreadOnly: true });
    expect(afterBulk.data).toHaveLength(0);
  });

  it('prevents retention pruning from deleting items saved by any user and keeps saved items readable after unsubscribe', async () => {
    await db.insert(user).values({ id: 'u1', name: 'One', email: 'u1@example.com', emailVerified: true });
    const [src] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk/rss' })
      .returning();
    await db.insert(subscriptions).values({ userId: 'u1', sourceId: src!.id, displayMode: 'teaser' });
    const oldDate = new Date(Date.now() - 100 * 86_400_000);
    const inserted = await db
      .insert(items)
      .values([
        { sourceId: src!.id, title: 'Saved old', url: 'https://dr.dk/saved', canonicalUrl: 'https://dr.dk/saved', firstSeenAt: oldDate },
        { sourceId: src!.id, title: 'Unsaved old', url: 'https://dr.dk/old', canonicalUrl: 'https://dr.dk/old', firstSeenAt: oldDate },
      ])
      .returning();

    await setItemState('u1', inserted[0]!.id, { saved: true });

    const pruned = await pruneSource(src!.id, { retentionDays: 30, retentionMaxItems: 500 });
    expect(pruned.deleted).toBe(1);

    // Unsubscribe user from source — savedOnly still surfaces the bookmarked item!
    await db.delete(subscriptions);
    const savedAfterUnsub = await listItems({ userId: 'u1', savedOnly: true });
    expect(savedAfterUnsub.data.map((i) => i.title)).toEqual(['Saved old']);
    expect((await getItem('u1', inserted[0]!.id))?.saved).toBe(true);

    // markItemsRead works on saved items even after unsubscribing, and handles >100 items up to pageSize 200
    expect(await markItemsRead('u1', [inserted[0]!.id])).toBe(1);
    expect((await getItem('u1', inserted[0]!.id))?.read).toBe(true);

    await db.insert(subscriptions).values({ userId: 'u1', sourceId: src!.id, displayMode: 'teaser' });
    const bulk = await db
      .insert(items)
      .values(
        Array.from({ length: 150 }, (_, idx) => ({
          sourceId: src!.id,
          title: `Bulk ${idx}`,
          url: `https://dr.dk/bulk-${idx}`,
          canonicalUrl: `https://dr.dk/bulk-${idx}`,
        })),
      )
      .returning({ id: items.id });
    expect(await markItemsRead('u1', bulk.map((b) => b.id))).toBe(150);
  });
});
