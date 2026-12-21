import { and, eq } from 'drizzle-orm';
import { db } from '@/server/db';
import { items, sources, type Item, type Source } from '@/server/db/schema';

const MINUTE = 60_000;

/** Deterministic sources and items for UI and e2e tests. */
export async function seedSourcesAndItems(): Promise<{
  sources: { dr: Source; tv2: Source };
  items: Item[];
}> {
  await db
    .insert(sources)
    .values([
      { key: 'dr', name: 'DR', url: 'https://www.dr.dk/nyheder' },
      { key: 'tv2', name: 'TV2', url: 'https://nyheder.tv2.dk' },
    ])
    .onConflictDoNothing();
  const [dr] = await db
    .select()
    .from(sources)
    .where(and(eq(sources.key, 'dr')));
  const [tv2] = await db
    .select()
    .from(sources)
    .where(and(eq(sources.key, 'tv2')));
  if (!dr || !tv2) throw new Error('failed to seed sources');

  const now = Date.now();
  const seeded = await db
    .insert(items)
    .values([
      { sourceId: dr.id, title: 'DR: First test headline', url: 'https://dr.dk/test-1', canonicalUrl: 'https://dr.dk/test-1', teaser: 'DR teaser one', firstSeenAt: new Date(now - MINUTE) },
      { sourceId: dr.id, title: 'DR: Second test headline', url: 'https://dr.dk/test-2', canonicalUrl: 'https://dr.dk/test-2', teaser: 'DR teaser two', firstSeenAt: new Date(now - 3 * MINUTE) },
      { sourceId: tv2.id, title: 'TV2: First test headline', url: 'https://tv2.dk/test-1', canonicalUrl: 'https://tv2.dk/test-1', teaser: 'TV2 teaser one', firstSeenAt: new Date(now - 2 * MINUTE) },
      { sourceId: tv2.id, title: 'TV2: Second test headline', url: 'https://tv2.dk/test-2', canonicalUrl: 'https://tv2.dk/test-2', teaser: 'TV2 teaser two', firstSeenAt: new Date(now - 4 * MINUTE) },
    ])
    .onConflictDoNothing()
    .returning();

  return { sources: { dr, tv2 }, items: seeded };
}
