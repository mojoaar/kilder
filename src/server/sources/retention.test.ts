import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, db } from '@/server/db';
import { items, sources } from '@/server/db/schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { pruneSource } from './retention';

const now = new Date('2026-12-21T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe('pruneSource', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('keeps the newest max items and removes anything older than the retention window', async () => {
    const [source] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();
    const rows = [6, 5, 4, 3, 2, 1].map((n) => ({
      sourceId: source.id,
      title: `Headline number ${n}`,
      url: `https://dr.dk/${n}`,
      canonicalUrl: `https://dr.dk/${n}`,
      firstSeenAt: daysAgo(n),
      imageKey: n === 1 ? 'old-image.webp' : null,
    }));
    await db.insert(items).values(rows);

    const result = await pruneSource(source.id, { retentionDays: 7, retentionMaxItems: 3 }, now);
    expect(result.deleted).toBe(3);
    const left = await db.select().from(items);
    expect(left.map((i) => i.title).sort()).toEqual([
      'Headline number 1',
      'Headline number 2',
      'Headline number 3',
    ]);
  });

  it('returns image keys of deleted items', async () => {
    const [source] = await db.insert(sources).values({ key: 'dr', name: 'DR', url: 'https://dr.dk' }).returning();
    await db.insert(items).values([
      { sourceId: source.id, title: 'Old item', url: 'https://dr.dk/old', canonicalUrl: 'https://dr.dk/old', firstSeenAt: daysAgo(30), imageKey: 'old.webp' },
      { sourceId: source.id, title: 'New item', url: 'https://dr.dk/new', canonicalUrl: 'https://dr.dk/new', firstSeenAt: daysAgo(1), imageKey: 'new.webp' },
    ]);
    const result = await pruneSource(source.id, { retentionDays: 7, retentionMaxItems: 50 }, now);
    expect(result).toEqual({ deleted: 1, imageKeys: ['old.webp'] });
  });
});
