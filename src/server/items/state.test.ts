import { and, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '@/test/db';
import { client, closeDb, db } from '../db';
import { runMigrations } from '../db/migrate';
import { user } from '../db/auth-schema';
import { items, sources, subscriptions, userItemStates } from '../db/schema';
import { pruneSource } from '../sources/retention';
import { enrichItems } from '../sources/enrich';
import { getItem, listItems } from './service';
import { markItemsRead, setItemState } from './state';

/** Polls pg_stat_activity until `expected` writers are blocked on an item or state lock. */
async function waitForBlockedWriters(expected: number, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = (await client.unsafe(
      `select count(*)::int as blocked
         from pg_stat_activity
        where state = 'active'
          and wait_event_type = 'Lock'
          and (
            query ilike '%user_item_states%'
            or (query ilike '%items%' and query ilike '%for update%')
          )`,
    )) as { blocked: number }[];
    if (Number(rows[0]?.blocked ?? 0) >= expected) return;
    if (Date.now() >= deadline) {
      throw new Error(`timed out waiting for ${expected} writers blocked on item/state locks`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** Reserves a connection, opens a transaction, and holds the item row FOR UPDATE. */
async function holdItemLock(itemId: string) {
  const reserved = await client.reserve();
  await reserved.unsafe('begin');
  await reserved.unsafe(`select * from items where id = '${itemId}' for update`);
  let open = true;
  const finish = async () => {
    if (open) {
      open = false;
      reserved.release();
    }
  };
  return {
    /** Runs SQL on the holding connection (still inside its transaction). */
    run: async (query: string) => {
      if (open) await reserved.unsafe(query);
    },
    /** Commits the holding transaction (persisting any `run` changes) and releases the lock. */
    commit: async () => {
      if (open) {
        await reserved.unsafe('commit');
        await finish();
      }
    },
    /** Rolls the holding transaction back and releases the lock. */
    release: async () => {
      if (open) {
        await reserved.unsafe('rollback').catch(() => {});
        await finish();
      }
    },
  };
}

/** Seeds a user subscribed to a fresh source plus one item, returning the item. */
async function seedItem(userId: string, sourceKey: string, title: string) {
  await db.insert(user).values({ id: userId, name: 'N', email: `${userId}@test.example`, emailVerified: true });
  const [src] = await db
    .insert(sources)
    .values({ key: sourceKey, name: 'S', url: `https://${sourceKey}.example/rss` })
    .returning();
  await db.insert(subscriptions).values({ userId, sourceId: src!.id, displayMode: 'teaser' });
  const [item] = await db
    .insert(items)
    .values({
      sourceId: src!.id,
      title,
      url: `https://${sourceKey}.example/${title}`,
      canonicalUrl: `https://${sourceKey}.example/${title}`,
    })
    .returning();
  return item!;
}

function stateWhere(userId: string, itemId: string) {
  return and(eq(userItemStates.userId, userId), eq(userItemStates.itemId, itemId));
}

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

  it('serializes concurrent saved and read patches so neither field is lost', async () => {
    const item = await seedItem('u1', 'dr', 'Concurrent');
    await db.insert(userItemStates).values({ userId: 'u1', itemId: item.id, savedAt: null, readAt: null });

    const lock = await holdItemLock(item.id);
    let savedPromise: Promise<unknown> | undefined;
    let readPromise: Promise<unknown> | undefined;
    try {
      savedPromise = setItemState('u1', item.id, { saved: true });
      readPromise = setItemState('u1', item.id, { read: true });
      await waitForBlockedWriters(2);

      await lock.commit();

      const [savedRes, readRes] = await Promise.all([savedPromise, readPromise]);
      expect(savedRes).toMatchObject({ ok: true, saved: true });
      expect(readRes).toMatchObject({ ok: true, read: true });

      const [row] = await db
        .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
        .from(userItemStates)
        .where(stateWhere('u1', item.id));
      expect(row!.savedAt).not.toBeNull();
      expect(row!.readAt).not.toBeNull();
    } finally {
      await lock.release();
      if (savedPromise) await savedPromise.catch(() => {});
      if (readPromise) await readPromise.catch(() => {});
    }
  });

  it('orders a concurrent clear and set so both effects survive', async () => {
    const item = await seedItem('u1', 'dr', 'ClearSet');
    await setItemState('u1', item.id, { saved: true });

    const lock = await holdItemLock(item.id);
    let clearPromise: Promise<unknown> | undefined;
    let readPromise: Promise<unknown> | undefined;
    try {
      clearPromise = setItemState('u1', item.id, { saved: false });
      readPromise = setItemState('u1', item.id, { read: true });
      await waitForBlockedWriters(2);

      await lock.commit();

      const [clearRes, readRes] = await Promise.all([clearPromise, readPromise]);
      expect(clearRes).toMatchObject({ ok: true, saved: false });
      expect(readRes).toMatchObject({ ok: true, read: true });

      const [row] = await db
        .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
        .from(userItemStates)
        .where(stateWhere('u1', item.id));
      expect(row!.savedAt).toBeNull();
      expect(row!.readAt).not.toBeNull();
    } finally {
      await lock.release();
      if (clearPromise) await clearPromise.catch(() => {});
      if (readPromise) await readPromise.catch(() => {});
    }
  });

  it('preserves the untouched field when patching only one field', async () => {
    const item = await seedItem('u1', 'dr', 'OneField');
    expect(await setItemState('u1', item.id, { saved: true })).toEqual({ ok: true, saved: true, read: false });
    expect(await setItemState('u1', item.id, { read: true })).toEqual({ ok: true, saved: true, read: true });
    expect(await setItemState('u1', item.id, { read: false })).toEqual({ ok: true, saved: true, read: false });

    const [row] = await db
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(stateWhere('u1', item.id));
    expect(row!.savedAt).not.toBeNull();
    expect(row!.readAt).toBeNull();
  });

  it('keeps the original timestamp when a field is set true again', async () => {
    const item = await seedItem('u1', 'dr', 'Timestamp');
    await setItemState('u1', item.id, { saved: true });
    const [first] = await db
      .select({ savedAt: userItemStates.savedAt })
      .from(userItemStates)
      .where(stateWhere('u1', item.id));

    await new Promise((r) => setTimeout(r, 5));
    await setItemState('u1', item.id, { saved: true });
    const [second] = await db
      .select({ savedAt: userItemStates.savedAt })
      .from(userItemStates)
      .where(stateWhere('u1', item.id));

    expect(second!.savedAt!.getTime()).toBe(first!.savedAt!.getTime());
  });

  it('removes the row only when both fields end up clear', async () => {
    const item = await seedItem('u1', 'dr', 'BothNull');
    await setItemState('u1', item.id, { saved: true, read: true });
    expect(await setItemState('u1', item.id, { saved: false, read: false })).toEqual({
      ok: true,
      saved: false,
      read: false,
    });
    const rows = await db
      .select({ itemId: userItemStates.itemId })
      .from(userItemStates)
      .where(stateWhere('u1', item.id));
    expect(rows).toHaveLength(0);
  });

  it('treats an empty patch as an explicit read of current state', async () => {
    const item = await seedItem('u1', 'dr', 'Empty');
    expect(await setItemState('u1', item.id, {})).toEqual({ ok: true, saved: false, read: false });
    const rows = await db
      .select({ itemId: userItemStates.itemId })
      .from(userItemStates)
      .where(stateWhere('u1', item.id));
    expect(rows).toHaveLength(0);

    await setItemState('u1', item.id, { saved: true, read: true });
    expect(await setItemState('u1', item.id, {})).toEqual({ ok: true, saved: true, read: true });
  });

  it('returns not_found for unsubscribed unsaved items and invalid ids', async () => {
    await db.insert(user).values({ id: 'u1', name: 'N', email: 'u1@test.example', emailVerified: true });
    const [src] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://dr.dk/rss' })
      .returning();
    const [item] = await db
      .insert(items)
      .values({ sourceId: src!.id, title: 'T', url: 'https://dr.dk/t', canonicalUrl: 'https://dr.dk/t' })
      .returning();

    // No subscription and no saved row: authorization is indistinguishable from a missing item.
    expect(await setItemState('u1', item!.id, { saved: true })).toEqual({ error: 'not_found' });
    expect(await setItemState('u1', 'not-a-uuid', { saved: true })).toEqual({ error: 'not_found' });
    expect(await setItemState('u1', '00000000-0000-4000-8000-000000000000', { saved: true })).toEqual({
      error: 'not_found',
    });
  });

  it('lets a saved item be unsaved after unsubscribe', async () => {
    const item = await seedItem('u1', 'dr', 'Saved');
    await setItemState('u1', item.id, { saved: true });
    await db.delete(subscriptions);
    expect(await setItemState('u1', item.id, { saved: false })).toEqual({ ok: true, saved: false, read: false });
    const rows = await db
      .select({ itemId: userItemStates.itemId })
      .from(userItemStates)
      .where(stateWhere('u1', item.id));
    expect(rows).toHaveLength(0);
  });

  it('marks read canonical across same-user-accessible duplicate stories without touching unrelated or other users', async () => {
    await db.insert(user).values([
      { id: 'u1', name: 'One', email: 'u1@example.com', emailVerified: true },
      { id: 'u2', name: 'Two', email: 'u2@example.com', emailVerified: true },
    ]);
    const [dr, tv2, other] = await db
      .insert(sources)
      .values([
        { key: 'canon-dr', name: 'DR', url: 'https://canon-dr.example/rss' },
        { key: 'canon-tv2', name: 'TV2', url: 'https://canon-tv2.example/rss' },
        { key: 'canon-other', name: 'Other', url: 'https://canon-other.example/rss' },
      ])
      .returning();
    // u1 subscribes to dr + tv2; u2 subscribes to dr + tv2 as well (independent state).
    await db.insert(subscriptions).values([
      { userId: 'u1', sourceId: dr!.id, displayMode: 'teaser' },
      { userId: 'u1', sourceId: tv2!.id, displayMode: 'teaser' },
      { userId: 'u2', sourceId: dr!.id, displayMode: 'teaser' },
      { userId: 'u2', sourceId: tv2!.id, displayMode: 'teaser' },
    ]);
    const canonical = 'https://canon.example/shared-story';
    const base = new Date('2026-12-20T10:00:00Z').getTime();
    // Distinct firstSeenAt keeps the DR row the deterministic ranking representative.
    const [drItem] = await db
      .insert(items)
      .values({ sourceId: dr!.id, title: 'Shared DR', url: canonical, canonicalUrl: canonical, firstSeenAt: new Date(base + 2000) })
      .returning();
    const [tv2Item] = await db
      .insert(items)
      .values({ sourceId: tv2!.id, title: 'Shared TV2', url: canonical, canonicalUrl: canonical, firstSeenAt: new Date(base + 1000) })
      .returning();
    // Unrelated source, same canonical URL, not subscribed by u1 or u2.
    const [otherItem] = await db
      .insert(items)
      .values({ sourceId: other!.id, title: 'Shared Other', url: canonical, canonicalUrl: canonical, firstSeenAt: new Date(base) })
      .returning();

    // Marking the visible representative read makes both authorized rows read.
    expect(await setItemState('u1', drItem.id, { read: true })).toEqual({ ok: true, saved: false, read: true });
    const u1States = await db
      .select({ itemId: userItemStates.itemId, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(eq(userItemStates.userId, 'u1'));
    const readIds = u1States.filter((r) => r.readAt !== null).map((r) => r.itemId).sort();
    expect(readIds).toEqual([drItem.id, tv2Item.id].sort());

    // The unread-only listing no longer returns the duplicate story.
    const unread = await listItems({ userId: 'u1', unreadOnly: true });
    expect(unread.data.map((i) => i.title)).toEqual([]);

    // Neither the unsubscribed sibling nor the second user's rows changed.
    const otherState = await db
      .select({ readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(stateWhere('u1', otherItem.id));
    expect(otherState).toHaveLength(0);
    const u2States = await db
      .select({ readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(eq(userItemStates.userId, 'u2'));
    expect(u2States).toHaveLength(0);

    // Marking the sibling unread makes the whole group unread consistently.
    expect(await setItemState('u1', tv2Item.id, { read: false })).toEqual({ ok: true, saved: false, read: false });
    const afterUnread = await listItems({ userId: 'u1', unreadOnly: true });
    expect(afterUnread.data.map((i) => i.title)).toEqual(['Shared DR']);
    const u1UnreadRows = await db
      .select({ readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(eq(userItemStates.userId, 'u1'));
    expect(u1UnreadRows).toHaveLength(0); // no rows survive: both-null rows are cleaned up
  });

  it('keeps saved physical-item-specific and usable after unsubscribe within a canonical group', async () => {
    await db.insert(user).values({ id: 'u1', name: 'One', email: 'u1@example.com', emailVerified: true });
    const [dr, tv2] = await db
      .insert(sources)
      .values([
        { key: 'saved-dr', name: 'DR', url: 'https://saved-dr.example/rss' },
        { key: 'saved-tv2', name: 'TV2', url: 'https://saved-tv2.example/rss' },
      ])
      .returning();
    await db.insert(subscriptions).values([
      { userId: 'u1', sourceId: dr!.id, displayMode: 'teaser' },
      { userId: 'u1', sourceId: tv2!.id, displayMode: 'teaser' },
    ]);
    const canonical = 'https://saved.example/story';
    const inserted = await db
      .insert(items)
      .values([
        { sourceId: dr!.id, title: 'Saved DR', url: canonical, canonicalUrl: canonical },
        { sourceId: tv2!.id, title: 'Saved TV2', url: canonical, canonicalUrl: canonical },
      ])
      .returning();
    const drItem = inserted[0]!;
    const tv2Item = inserted[1]!;

    // Saving only the DR representative must not mark the TV2 sibling saved.
    expect(await setItemState('u1', drItem.id, { saved: true })).toEqual({ ok: true, saved: true, read: false });
    const savedOnly = await listItems({ userId: 'u1', savedOnly: true });
    expect(savedOnly.data.map((i) => i.title)).toEqual(['Saved DR']);
    const tv2State = await db
      .select({ savedAt: userItemStates.savedAt })
      .from(userItemStates)
      .where(stateWhere('u1', tv2Item.id));
    expect(tv2State).toHaveLength(0);

    // After unsubscribe, the saved item remains usable (read and unsave still work).
    await db.delete(subscriptions);
    expect(await setItemState('u1', drItem.id, { read: true })).toEqual({ ok: true, saved: true, read: true });
    expect(await markItemsRead('u1', [drItem.id])).toBe(1);
    expect(await setItemState('u1', drItem.id, { saved: false })).toEqual({ ok: true, saved: false, read: true });
  });

  it('markItemsRead caps at 200 distinct valid inputs and expands authorized canonical groups', async () => {
    await db.insert(user).values({ id: 'u1', name: 'One', email: 'u1@example.com', emailVerified: true });
    const [dr, other] = await db
      .insert(sources)
      .values([
        { key: 'bulk-dr', name: 'DR', url: 'https://bulk-dr.example/rss' },
        { key: 'bulk-other', name: 'Other', url: 'https://bulk-other.example/rss' },
      ])
      .returning();
    await db.insert(subscriptions).values({ userId: 'u1', sourceId: dr!.id, displayMode: 'teaser' });
    const subscribed = await db
      .insert(items)
      .values(
        Array.from({ length: 210 }, (_, idx) => ({
          sourceId: dr!.id,
          title: `Sub ${idx}`,
          url: `https://bulk.example/sub-${idx}`,
          canonicalUrl: `https://bulk.example/sub-${idx}`,
        })),
      )
      .returning({ id: items.id });
    const [unauthorized] = await db
      .insert(items)
      .values({
        sourceId: other!.id,
        title: 'Unauthorized',
        url: 'https://bulk.example/unauthorized',
        canonicalUrl: 'https://bulk.example/unauthorized',
      })
      .returning();

    const ids = subscribed.map((b) => b.id);
    // 210 valid + repeated ids + invalid + unauthorized; only 200 distinct valid inputs are resolved.
    const count = await markItemsRead('u1', [
      ...ids,
      ids[0]!,
      ids[1]!,
      'not-a-uuid',
      unauthorized!.id,
    ]);
    expect(count).toBe(200);

    const rows = await db
      .select({ itemId: userItemStates.itemId })
      .from(userItemStates)
      .where(eq(userItemStates.userId, 'u1'));
    expect(rows).toHaveLength(200);
    expect(rows.map((r) => r.itemId)).not.toContain(unauthorized!.id);
  });

  // --- Redirect-merge vs state-write synchronization (B3 fix round 1) ---

  async function seedMergeRace() {
    const [source] = await db
      .insert(sources)
      .values({ key: 'race', name: 'Race', url: 'https://race.example/rss' })
      .returning();
    const canonicalUrl = 'https://race.example/story/canonical';
    const [survivor] = await db
      .insert(items)
      .values({ sourceId: source!.id, title: 'Canonical', url: canonicalUrl, canonicalUrl })
      .returning();
    const oldUrl = 'https://race.example/story/old-slug';
    const [dup] = await db
      .insert(items)
      .values({ sourceId: source!.id, title: 'Old slug', url: oldUrl, canonicalUrl: oldUrl })
      .returning();
    await db.insert(user).values([
      { id: 'race-u1', name: 'One', email: 'race-u1@example.com', emailVerified: true },
      { id: 'race-u2', name: 'Two', email: 'race-u2@example.com', emailVerified: true },
    ]);
    await db.insert(subscriptions).values([
      { userId: 'race-u1', sourceId: source!.id, displayMode: 'teaser' },
      { userId: 'race-u2', sourceId: source!.id, displayMode: 'teaser' },
    ]);
    return { source: source!, survivor: survivor!, dup: dup!, canonicalUrl };
  }

  it('merges a committed save and read onto the survivor when a redirect runs (writer wins)', async () => {
    const { source, survivor, dup, canonicalUrl } = await seedMergeRace();

    // Hold the merge before its transaction so the state writes commit first.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const mergePromise = enrichItems(
      [
        {
          id: dup.id,
          sourceId: source.id,
          url: dup.url,
          canonicalUrl: dup.canonicalUrl,
          title: dup.title,
          teaser: null,
          imageKey: null,
        },
      ],
      {
        fetcher: async () => {
          await gate;
          return { text: '<html></html>', finalUrl: canonicalUrl };
        },
        save: async () => null,
      },
    );

    expect(await setItemState('race-u1', dup.id, { saved: true })).toEqual({ ok: true, saved: true, read: false });
    expect(await setItemState('race-u2', dup.id, { read: true })).toEqual({ ok: true, saved: false, read: true });
    const [u1Saved] = await db
      .select({ savedAt: userItemStates.savedAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u1'), eq(userItemStates.itemId, dup.id)));
    const [u2Read] = await db
      .select({ readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u2'), eq(userItemStates.itemId, dup.id)));

    release();
    await mergePromise;

    const remaining = await db.select().from(items).where(eq(items.sourceId, source.id));
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.id).toBe(survivor.id);

    const [survU1] = await db
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u1'), eq(userItemStates.itemId, survivor.id)));
    expect(survU1!.savedAt!.getTime()).toBe(u1Saved!.savedAt!.getTime());
    expect(survU1!.readAt).toBeNull();

    const [survU2] = await db
      .select({ savedAt: userItemStates.savedAt, readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u2'), eq(userItemStates.itemId, survivor.id)));
    expect(survU2!.savedAt).toBeNull();
    expect(survU2!.readAt!.getTime()).toBe(u2Read!.readAt!.getTime());

    const orphan = await db.select().from(userItemStates).where(eq(userItemStates.itemId, dup.id));
    expect(orphan).toHaveLength(0);
  });

  it('returns not_found when a blocked save loses the race to a redirect merge (merge wins)', async () => {
    const { dup } = await seedMergeRace();

    const lock = await holdItemLock(dup.id);
    let savePromise: Promise<unknown>;
    try {
      savePromise = setItemState('race-u1', dup.id, { saved: true });
      await waitForBlockedWriters(1);
      // The merge deletes the duplicate while the save is blocked on its row lock.
      await lock.run(`delete from items where id = '${dup.id}'`);
      await lock.commit();
    } finally {
      await lock.release();
    }
    expect(await savePromise).toEqual({ error: 'not_found' });
    const rows = await db
      .select()
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u1'), eq(userItemStates.itemId, dup.id)));
    expect(rows).toHaveLength(0);
  });

  it('returns not_found when a blocked canonical read loses the race to a redirect merge (merge wins)', async () => {
    const { dup } = await seedMergeRace();

    const lock = await holdItemLock(dup.id);
    let readPromise: Promise<unknown>;
    try {
      readPromise = setItemState('race-u1', dup.id, { read: true });
      await waitForBlockedWriters(1);
      await lock.run(`delete from items where id = '${dup.id}'`);
      await lock.commit();
    } finally {
      await lock.release();
    }
    expect(await readPromise).toEqual({ error: 'not_found' });
    const rows = await db
      .select()
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u1'), eq(userItemStates.itemId, dup.id)));
    expect(rows).toHaveLength(0);
  });

  it('excludes a duplicate deleted mid-read without FK failure or lost rows (merge wins, bulk)', async () => {
    const { survivor, dup } = await seedMergeRace();

    const lock = await holdItemLock(dup.id);
    let readPromise: Promise<number>;
    try {
      readPromise = markItemsRead('race-u1', [survivor.id, dup.id]);
      await waitForBlockedWriters(1);
      await lock.run(`delete from items where id = '${dup.id}'`);
      await lock.commit();
    } finally {
      await lock.release();
    }
    // The surviving canonical row is still marked read; the deleted duplicate is simply absent.
    expect(await readPromise).toBe(1);
    const [surv] = await db
      .select({ readAt: userItemStates.readAt })
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u1'), eq(userItemStates.itemId, survivor.id)));
    expect(surv!.readAt).not.toBeNull();
    const dupState = await db
      .select()
      .from(userItemStates)
      .where(and(eq(userItemStates.userId, 'race-u1'), eq(userItemStates.itemId, dup.id)));
    expect(dupState).toHaveLength(0);
  });
});
