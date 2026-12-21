import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, closeDb } from './index';
import { runMigrations } from './migrate';
import { items, sources } from './schema';
import { resetDb } from '@/test/db';

describe('schema', () => {
  it('migrates and enforces unique canonical url per source', async () => {
    await runMigrations();
    await resetDb();
    const [source] = await db
      .insert(sources)
      .values({ key: 'dr', name: 'DR', url: 'https://www.dr.dk/nyheder' })
      .returning();
    expect(source.id).toBeTruthy();

    const row = {
      sourceId: source.id,
      title: 'Hello',
      url: 'https://www.dr.dk/nyheder/1',
      canonicalUrl: 'https://www.dr.dk/nyheder/1',
    };
    const first = await db.insert(items).values(row).onConflictDoNothing().returning();
    const second = await db.insert(items).values(row).onConflictDoNothing().returning();
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);

    const [found] = await db.select().from(items).where(eq(items.sourceId, source.id));
    expect(found.title).toBe('Hello');
    await closeDb();
  });
});
