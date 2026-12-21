import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, db } from '@/server/db';
import { items, scrapeRuns, sources } from '@/server/db/schema';
import { user } from '@/server/db/auth-schema';
import { resetDb } from '@/test/db';
import { runMigrations } from '@/server/db/migrate';
import { seedSourcesAndItems } from '@/test/seed';
import { getAdminStats } from './stats';

describe('getAdminStats', () => {
  beforeEach(async () => {
    await runMigrations();
    await resetDb();
  });
  afterAll(async () => {
    await closeDb();
  });

  it('counts users, admins, sources, items and recent runs', async () => {
    await seedSourcesAndItems();
    await db.insert(user).values([
      { id: 'admin-1', name: 'Admin', email: 'admin@example.test', role: 'admin' },
      { id: 'user-1', name: 'User', email: 'user@example.test', role: 'user' },
    ]);
    const [dr] = await db.select().from(sources).where(eq(sources.key, 'dr'));
    await db.update(sources).set({ enabled: false }).where(eq(sources.id, dr!.id));
    const now = new Date();
    const old = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    await db.insert(items).values({
      sourceId: dr!.id,
      title: 'Old item',
      url: 'https://dr.dk/old',
      canonicalUrl: 'https://dr.dk/old',
      firstSeenAt: old,
    });
    await db.insert(scrapeRuns).values([
      { sourceId: dr!.id, startedAt: now, status: 'ok', itemCount: 3, newCount: 1 },
      { sourceId: dr!.id, startedAt: now, status: 'failed', error: 'boom' },
      { sourceId: dr!.id, startedAt: old, status: 'ok' },
      { sourceId: dr!.id, startedAt: old, status: 'failed' },
    ]);

    const stats = await getAdminStats();

    expect(stats).toEqual({
      users: 2,
      admins: 1,
      sources: 2,
      enabledSources: 1,
      items: 5,
      itemsLast24h: 4,
      runsLast24h: { ok: 1, failed: 1 },
    });
  });
});
